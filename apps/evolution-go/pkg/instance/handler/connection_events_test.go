package instance_handler

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

// The admin area reads the connection history of every number, so the route is
// only registered behind the global key (pkg/routes/routes.go).
func TestConnectionEvents(t *testing.T) {
	gin.SetMode(gin.TestMode)
	newEngine := func() (*gin.Engine, *fakeInstanceService) {
		svc := newFakeInstanceService()
		engine := gin.New()
		engine.GET("/instance/connection-events", (&instanceHandler{instanceService: svc}).ConnectionEvents)
		return engine, svc
	}

	engine, svc := newEngine()
	res := doRequest(engine, http.MethodGet, "/instance/connection-events?since=2026-12-28T10:00:00Z", "", "")
	if res.Code != http.StatusOK {
		t.Fatalf("status = %d (body %s)", res.Code, res.Body.String())
	}
	if want := time.Date(2026, 12, 28, 10, 0, 0, 0, time.UTC); len(svc.connectionEventsSince) != 1 || !svc.connectionEventsSince[0].Equal(want) {
		t.Fatalf("since = %v, want %v", svc.connectionEventsSince, want)
	}
	for _, field := range []string{`"instanceId":"` + instanceAId, `"event":"LoggedOut"`, `"reason":"401"`, `"createdAt"`} {
		if !strings.Contains(res.Body.String(), field) {
			t.Fatalf("body %s misses %s", res.Body.String(), field)
		}
	}

	engine, svc = newEngine()
	res = doRequest(engine, http.MethodGet, "/instance/connection-events?since=ontem", "", "")
	if res.Code != http.StatusBadRequest || len(svc.connectionEventsSince) != 0 {
		t.Fatalf("status = %d, calls = %v, want a refusal before the query", res.Code, svc.connectionEventsSince)
	}
}
