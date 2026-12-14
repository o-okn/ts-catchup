// Package validation は 08 章（外から来るデータの検証）の Go 側。
package validation

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Repo は GitHub の GET /repos/{owner}/{repo} のレスポンスのうち、使うものだけ。
type Repo struct {
	FullName        string    `json:"full_name"`
	StargazersCount int       `json:"stargazers_count"`
	Topics          []string  `json:"topics"`
	License         *License  `json:"license"`
	PushedAt        time.Time `json:"pushed_at"`
}

// License はリポジトリのライセンス。ないときは Repo.License が nil になる。
type License struct {
	SPDXID string `json:"spdx_id"`
}

// Validate は json.Unmarshal が見ない「値として正しいか」を確かめる。
// 見つけた問題はまとめて返す。
func (r Repo) Validate() error {
	var errs []error
	if owner, name, ok := strings.Cut(r.FullName, "/"); !ok || owner == "" || name == "" || strings.Contains(name, "/") {
		errs = append(errs, fmt.Errorf("full_name: %q は owner/name の形ではない", r.FullName))
	}
	if r.StargazersCount < 0 {
		errs = append(errs, fmt.Errorf("stargazers_count: %d は負の数", r.StargazersCount))
	}
	if r.Topics == nil {
		errs = append(errs, errors.New("topics: ない"))
	}
	if r.PushedAt.IsZero() {
		errs = append(errs, errors.New("pushed_at: ない"))
	}
	return errors.Join(errs...)
}

// DecodeRepo は JSON を Repo に読み、検証する。
func DecodeRepo(data []byte) (Repo, error) {
	var r Repo
	if err := json.Unmarshal(data, &r); err != nil {
		return Repo{}, fmt.Errorf("decode repo: %w", err)
	}
	if err := r.Validate(); err != nil {
		return Repo{}, fmt.Errorf("validate repo: %w", err)
	}
	return r, nil
}

// FetchRepo は baseURL（本番では https://api.github.com）からリポジトリを取得する。
func FetchRepo(ctx context.Context, client *http.Client, baseURL, owner, name string) (Repo, error) {
	u := baseURL + "/repos/" + url.PathEscape(owner) + "/" + url.PathEscape(name)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return Repo{}, err
	}
	res, err := client.Do(req)
	if err != nil {
		return Repo{}, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return Repo{}, fmt.Errorf("GET %s: %s", u, res.Status)
	}
	data, err := io.ReadAll(res.Body)
	if err != nil {
		return Repo{}, err
	}
	return DecodeRepo(data)
}
