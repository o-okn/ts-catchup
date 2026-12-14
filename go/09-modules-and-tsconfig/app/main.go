// Command app は textkit をモジュールパスで import して使う。
package main

import (
	"fmt"
	"os"

	textkit "github.com/o-okn/ts-catchup/go/09-modules-and-tsconfig"
)

func summarize(title string) string {
	return fmt.Sprintf("%s (%d words)", textkit.Slugify(title), textkit.WordCount(title))
}

func main() {
	title := "Hello TypeScript World"
	if len(os.Args) > 1 {
		title = os.Args[1]
	}
	fmt.Println(summarize(title))
}
