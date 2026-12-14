// Command server は notes を返す HTTP サーバー。
//
//	go run ./10-runtimes/server [notes.md]
package main

import (
	"context"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"

	runtimes "github.com/o-okn/ts-catchup/go/10-runtimes"
)

func main() {
	notes := runtimes.DefaultNotes
	if len(os.Args) > 1 {
		b, err := os.ReadFile(os.Args[1])
		if err != nil {
			log.Fatal(err)
		}
		notes = string(b)
	}

	addr := "127.0.0.1:" + os.Getenv("PORT")
	if os.Getenv("PORT") == "" {
		addr = "127.0.0.1:0"
	}
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("listening on http://%s", ln.Addr())

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	srv := &http.Server{Handler: runtimes.NewHandler(notes)}
	serveErr := make(chan error, 1)
	go func() { serveErr <- srv.Serve(ln) }()

	select {
	case err := <-serveErr:
		if !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	case <-ctx.Done():
		stop()
		// Shutdown は処理中のリクエストが終わるまで待つ。待ち終えてから main を抜ける。
		if err := srv.Shutdown(context.Background()); err != nil {
			log.Fatal(err)
		}
	}
}
