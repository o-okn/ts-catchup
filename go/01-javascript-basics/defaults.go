package basics

// PortOrDefault は 0（ゼロ値）を「未指定」とみなす。0 番ポートを指定する手段はない。
func PortOrDefault(port int) int {
	if port == 0 {
		return 8080
	}
	return port
}

// PortPtrOrDefault は nil を「未指定」とみなすので、0 と区別できる。
func PortPtrOrDefault(port *int) int {
	if port == nil {
		return 8080
	}
	return *port
}

// Server は Config の中の入れ子の設定。
type Server struct {
	Port *int
}

// Config は省略できる入れ子の設定。
type Config struct {
	Server *Server
}

// PortOf は途中が nil かどうかを 1 段ずつ確かめる（TS の ?. にあたる）。
func PortOf(c Config) (int, bool) {
	if c.Server == nil || c.Server.Port == nil {
		return 0, false
	}
	return *c.Server.Port, true
}
