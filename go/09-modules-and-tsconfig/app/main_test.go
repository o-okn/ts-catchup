package main

import "testing"

func TestSummarize(t *testing.T) {
	if got, want := summarize("Hello TypeScript World"), "hello-typescript-world (3 words)"; got != want {
		t.Errorf("summarize() = %q, want %q", got, want)
	}
}
