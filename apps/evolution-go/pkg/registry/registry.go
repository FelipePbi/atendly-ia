// Package registry holds the per-instance state shared by every goroutine of
// the service: the WhatsApp clients, their event handlers and their kill
// channels.
//
// They used to be plain maps. Each number connects in its own goroutine, so two
// numbers starting together wrote to the same map and Go aborted the whole
// process with "fatal error: concurrent map writes", which cannot be recovered
// (observed in production on 2026-12-30, during a deploy).
package registry

import "sync"

// Map is a map keyed by instance id, safe for concurrent use. A nil Map reads
// as empty, like a nil Go map.
type Map[V any] struct {
	mu      sync.RWMutex
	entries map[string]V
}

func New[V any]() *Map[V] {
	return &Map[V]{entries: make(map[string]V)}
}

// Get returns the value, or the zero value when there is none.
func (m *Map[V]) Get(id string) V {
	value, _ := m.Lookup(id)
	return value
}

// Lookup returns the value and whether it exists.
func (m *Map[V]) Lookup(id string) (V, bool) {
	if m == nil {
		var zero V
		return zero, false
	}
	m.mu.RLock()
	defer m.mu.RUnlock()
	value, exists := m.entries[id]
	return value, exists
}

func (m *Map[V]) Set(id string, value V) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.entries[id] = value
}

func (m *Map[V]) Delete(id string) {
	m.Take(id)
}

// Take removes the value and hands it to the caller. Of several concurrent
// callers only one gets it, so a channel taken here is closed only once.
func (m *Map[V]) Take(id string) (V, bool) {
	if m == nil {
		var zero V
		return zero, false
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	value, exists := m.entries[id]
	delete(m.entries, id)
	return value, exists
}

// DeleteIf removes the value only if it still matches, and reports whether it
// did. It keeps an old client from removing the one that replaced it. The match
// function must not use the Map.
func (m *Map[V]) DeleteIf(id string, match func(V) bool) bool {
	if m == nil {
		return false
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	value, exists := m.entries[id]
	if !exists || !match(value) {
		return false
	}
	delete(m.entries, id)
	return true
}
