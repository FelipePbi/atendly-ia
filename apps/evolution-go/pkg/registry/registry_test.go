package registry

import (
	"fmt"
	"sync"
	"sync/atomic"
	"testing"
)

// Regression for the crash of 2026-12-30: with a plain map this test dies with
// "fatal error: concurrent map writes" instead of failing.
func TestManyInstancesStartAndStopTogether(t *testing.T) {
	clients := New[*int]()
	var wg sync.WaitGroup
	for n := range 64 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			id := fmt.Sprintf("instance-%d", n)
			for round := range 500 {
				value := round
				clients.Set(id, &value)
				if got := clients.Get(id); got == nil || *got != round {
					t.Errorf("%s: got %v, want %d", id, got, round)
				}
				clients.Get(fmt.Sprintf("instance-%d", (n+1)%64))
				clients.Delete(id)
			}
		}()
	}
	wg.Wait()
}

// Two callers closing the same kill channel would panic.
func TestTakeHandsTheValueToOneCallerOnly(t *testing.T) {
	channels := New[chan bool]()
	for range 200 {
		channels.Set("a", make(chan bool))
		var taken atomic.Int32
		var wg sync.WaitGroup
		for range 8 {
			wg.Add(1)
			go func() {
				defer wg.Done()
				if channel, ok := channels.Take("a"); ok {
					close(channel)
					taken.Add(1)
				}
			}()
		}
		wg.Wait()
		if taken.Load() != 1 {
			t.Fatalf("taken %d times, want 1", taken.Load())
		}
	}
}

func TestDeleteIfKeepsTheReplacement(t *testing.T) {
	clients := New[*int]()
	old, replacement := new(int), new(int)
	clients.Set("a", replacement)
	if clients.DeleteIf("a", func(client *int) bool { return client == old }) {
		t.Fatal("the old client removed its replacement")
	}
	if clients.Get("a") != replacement {
		t.Fatal("the replacement is gone")
	}
	if !clients.DeleteIf("a", func(client *int) bool { return client == replacement }) {
		t.Fatal("the current client was not removed")
	}
}

func TestMissingAndNilReadAsEmpty(t *testing.T) {
	for _, clients := range []*Map[*int]{New[*int](), nil} {
		if _, exists := clients.Lookup("a"); exists || clients.Get("a") != nil {
			t.Fatal("an unknown instance has a client")
		}
		clients.Delete("a")
	}
}
