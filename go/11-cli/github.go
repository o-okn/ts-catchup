package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
)

// Issue は GET /repos/{owner}/{repo}/issues の要素のうち、使うものだけ。
type Issue struct {
	Number      int              `json:"number"`
	Title       string           `json:"title"`
	Labels      []Label          `json:"labels"`
	PullRequest *json.RawMessage `json:"pull_request"`
}

// Label は issue のラベル。
type Label struct {
	Name string `json:"name"`
}

// Validate は json.Unmarshal が見ない値の条件を確かめる。
func (i Issue) Validate() error {
	var errs []error
	if i.Number <= 0 {
		errs = append(errs, fmt.Errorf("number: %d は正の数ではない", i.Number))
	}
	if i.Labels == nil {
		errs = append(errs, fmt.Errorf("#%d labels: ない", i.Number))
	}
	return errors.Join(errs...)
}

// IsPullRequest は pull request かどうか。issues の API は pull request も返す。
func (i Issue) IsPullRequest() bool {
	return i.PullRequest != nil
}

type pageRequest struct {
	owner, repo, state string
	page, perPage      int
	token              string
}

type page struct {
	issues   []Issue
	lastPage int
}

func issuesURL(baseURL string, req pageRequest) string {
	q := url.Values{}
	q.Set("state", req.state)
	q.Set("per_page", strconv.Itoa(req.perPage))
	q.Set("page", strconv.Itoa(req.page))
	return baseURL + "/repos/" + url.PathEscape(req.owner) + "/" + url.PathEscape(req.repo) + "/issues?" + q.Encode()
}

func fetchIssuesPage(ctx context.Context, client *http.Client, baseURL string, req pageRequest) (page, error) {
	u := issuesURL(baseURL, req)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return page{}, err
	}
	httpReq.Header.Set("Accept", "application/vnd.github+json")
	httpReq.Header.Set("X-GitHub-Api-Version", "2022-11-28")
	if req.token != "" {
		httpReq.Header.Set("Authorization", "Bearer "+req.token)
	}

	res, err := client.Do(httpReq)
	if err != nil {
		return page{}, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		_, _ = io.Copy(io.Discard, res.Body)
		return page{}, fmt.Errorf("GET %s: %s", u, res.Status)
	}

	var issues []Issue
	if err := json.NewDecoder(res.Body).Decode(&issues); err != nil {
		return page{}, fmt.Errorf("GET %s: unexpected response: %w", u, err)
	}
	var errs []error
	for _, is := range issues {
		errs = append(errs, is.Validate())
	}
	if err := errors.Join(errs...); err != nil {
		return page{}, fmt.Errorf("GET %s: unexpected response: %w", u, err)
	}
	return page{issues: issues, lastPage: lastPageOf(res.Header.Get("Link"), req.page)}, nil
}

var lastLink = regexp.MustCompile(`<([^>]+)>;\s*rel="last"`)

// lastPageOf は Link ヘッダから最後のページ番号を取る。なければ current。
func lastPageOf(link string, current int) int {
	for part := range strings.SplitSeq(link, ",") {
		m := lastLink.FindStringSubmatch(part)
		if m == nil {
			continue
		}
		u, err := url.Parse(m[1])
		if err != nil {
			continue
		}
		if n, err := strconv.Atoi(u.Query().Get("page")); err == nil && n > 0 {
			return n
		}
	}
	return current
}
