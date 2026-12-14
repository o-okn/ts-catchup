// Command issue-labels は GitHub のリポジトリの issue をラベルごとに数える。
//
//	go run ./11-cli [flags] <owner/repo>
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync"
	"time"
)

const (
	exitOK          = 0
	exitError       = 1
	exitUsage       = 2
	exitInterrupted = 130
	perPage         = 100
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	code := run(ctx, os.Args[1:], os.Stdout, os.Stderr, os.Getenv, http.DefaultClient, "https://api.github.com")
	stop()
	os.Exit(code)
}

type options struct {
	owner, repo, state string
	concurrency        int
	timeout            time.Duration
	maxPages           int
}

var errHelp = flag.ErrHelp

func parseOptions(args []string, stderr io.Writer) (options, error) {
	fs := flag.NewFlagSet("issue-labels", flag.ContinueOnError)
	fs.SetOutput(stderr)
	fs.Usage = func() {
		fmt.Fprintln(fs.Output(), "使い方: issue-labels [flags] <owner/repo>")
		fmt.Fprintln(fs.Output(), "\nGitHub のリポジトリの issue をラベルごとに数える（pull request は除く）。\n\nflags:")
		fs.PrintDefaults()
	}
	opts := options{}
	fs.StringVar(&opts.state, "state", "open", "対象の issue（open / closed / all）")
	fs.IntVar(&opts.concurrency, "concurrency", 4, "同時に取得するページ数")
	fs.DurationVar(&opts.timeout, "timeout", 30*time.Second, "全体のタイムアウト")
	fs.IntVar(&opts.maxPages, "max-pages", 10, "取得するページ数の上限")
	if err := fs.Parse(args); err != nil {
		return options{}, err
	}

	var errs []error
	if fs.NArg() != 1 {
		errs = append(errs, errors.New("<owner/repo> を 1 つ指定する"))
	} else {
		owner, repo, ok := strings.Cut(fs.Arg(0), "/")
		if !ok || owner == "" || repo == "" || strings.Contains(repo, "/") {
			errs = append(errs, fmt.Errorf("<owner/repo> の形ではない: %s", fs.Arg(0)))
		}
		opts.owner, opts.repo = owner, repo
	}
	switch opts.state {
	case "open", "closed", "all":
	default:
		errs = append(errs, fmt.Errorf("-state は open / closed / all のどれか: %s", opts.state))
	}
	if opts.concurrency < 1 {
		errs = append(errs, fmt.Errorf("-concurrency は 1 以上: %d", opts.concurrency))
	}
	if opts.timeout <= 0 {
		errs = append(errs, fmt.Errorf("-timeout は正の時間: %s", opts.timeout))
	}
	if opts.maxPages < 1 {
		errs = append(errs, fmt.Errorf("-max-pages は 1 以上: %d", opts.maxPages))
	}
	if err := errors.Join(errs...); err != nil {
		fmt.Fprintf(stderr, "error: %v\n\n", err)
		fs.Usage()
		return options{}, err
	}
	return opts, nil
}

func run(ctx context.Context, args []string, stdout, stderr io.Writer, getenv func(string) string, client *http.Client, baseURL string) int {
	opts, err := parseOptions(args, stderr)
	if errors.Is(err, errHelp) {
		return exitOK
	}
	if err != nil {
		return exitUsage
	}

	timeoutCtx, cancel := context.WithTimeout(ctx, opts.timeout)
	defer cancel()

	issues, pages, lastPage, err := fetchAllIssues(timeoutCtx, client, baseURL, opts, getenv("GITHUB_TOKEN"))
	switch {
	case ctx.Err() != nil:
		fmt.Fprintln(stderr, "中断した")
		return exitInterrupted
	case errors.Is(err, context.DeadlineExceeded):
		fmt.Fprintf(stderr, "タイムアウトした（%s）\n", opts.timeout)
		return exitError
	case err != nil:
		fmt.Fprintf(stderr, "error: %v\n", err)
		return exitError
	}

	total := 0
	for _, is := range issues {
		if !is.IsPullRequest() {
			total++
		}
	}
	fmt.Fprint(stdout, formatTable(countByLabel(issues), total))
	if lastPage > pages {
		fmt.Fprintf(stderr, "warning: %d ページのうち %d ページだけ数えた（-max-pages）\n", lastPage, pages)
	}
	return exitOK
}

func fetchAllIssues(ctx context.Context, client *http.Client, baseURL string, opts options, token string) (issues []Issue, pages, lastPage int, err error) {
	base := pageRequest{owner: opts.owner, repo: opts.repo, state: opts.state, perPage: perPage, token: token}

	req := base
	req.page = 1
	first, err := fetchIssuesPage(ctx, client, baseURL, req)
	if err != nil {
		return nil, 0, 0, err
	}
	pages = min(first.lastPage, opts.maxPages)

	// 最初のエラーで残りを止めるため、子の context を作る。
	ctx, cancel := context.WithCancelCause(ctx)
	defer cancel(nil)

	results := make([]page, pages)
	results[0] = first
	sem := make(chan struct{}, opts.concurrency)
	var wg sync.WaitGroup
	for p := 2; p <= pages; p++ {
		wg.Go(func() {
			select {
			case sem <- struct{}{}:
			case <-ctx.Done():
				return
			}
			defer func() { <-sem }()
			req := base
			req.page = p
			res, err := fetchIssuesPage(ctx, client, baseURL, req)
			if err != nil {
				cancel(err)
				return
			}
			results[p-1] = res
		})
	}
	wg.Wait()
	if err := context.Cause(ctx); err != nil {
		return nil, 0, 0, err
	}

	for _, r := range results {
		issues = append(issues, r.issues...)
	}
	return issues, pages, first.lastPage, nil
}
