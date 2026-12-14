// routegen は typelevel.Routes から routes_gen.go を書き出す。
// go/05-type-level で go generate を実行すると呼ばれる。
package main

import (
	"log"
	"os"

	typelevel "github.com/o-okn/ts-catchup/go/05-type-level"
	"github.com/o-okn/ts-catchup/go/05-type-level/routegen"
)

func main() {
	src, err := routegen.Generate("typelevel", typelevel.Routes)
	if err != nil {
		log.Fatal(err)
	}
	if err := os.WriteFile("routes_gen.go", src, 0o644); err != nil {
		log.Fatal(err)
	}
}
