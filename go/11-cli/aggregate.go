package main

import (
	"cmp"
	"fmt"
	"maps"
	"slices"
	"strings"
	"unicode/utf8"
)

const noLabel = "(ラベルなし)"

type labelCount struct {
	label string
	count int
}

func countByLabel(issues []Issue) []labelCount {
	counts := map[string]int{}
	for _, is := range issues {
		if is.IsPullRequest() {
			continue
		}
		if len(is.Labels) == 0 {
			counts[noLabel]++
			continue
		}
		seen := map[string]bool{}
		for _, l := range is.Labels {
			if !seen[l.Name] {
				seen[l.Name] = true
				counts[l.Name]++
			}
		}
	}
	rows := make([]labelCount, 0, len(counts))
	for _, label := range slices.Sorted(maps.Keys(counts)) {
		rows = append(rows, labelCount{label, counts[label]})
	}
	slices.SortStableFunc(rows, func(a, b labelCount) int {
		return cmp.Compare(b.count, a.count)
	})
	return rows
}

func formatTable(rows []labelCount, total int) string {
	width := 5
	for _, r := range rows {
		width = max(width, utf8.RuneCountInString(r.label))
	}
	var b strings.Builder
	for _, r := range rows {
		fmt.Fprintf(&b, "%-*s  %5d\n", width, r.label, r.count)
	}
	fmt.Fprintf(&b, "%-*s  %5d\n", width, "total", total)
	return b.String()
}
