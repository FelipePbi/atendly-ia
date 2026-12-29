package instance_model

import "time"

// ConnectionEvent is one change in an instance's WhatsApp connection. Container
// logs are lost on every deploy, and without this table there was no way to
// tell when a number dropped or why (2026-12-27).
type ConnectionEvent struct {
	Id         uint      `json:"id" gorm:"primaryKey"`
	InstanceId string    `json:"instanceId" gorm:"type:uuid;index:idx_connection_events_instance_created,priority:1"`
	Event      string    `json:"event" gorm:"not null"`
	Reason     string    `json:"reason" gorm:"not null;default:''"`
	CreatedAt  time.Time `json:"createdAt" gorm:"autoCreateTime;index:idx_connection_events_instance_created,priority:2"`
}
