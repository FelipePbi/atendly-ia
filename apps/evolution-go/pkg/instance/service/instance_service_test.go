package instance_service

import (
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/EvolutionAPI/evolution-go/pkg/config"
	instance_model "github.com/EvolutionAPI/evolution-go/pkg/instance/model"
	logger_wrapper "github.com/EvolutionAPI/evolution-go/pkg/logger"
	poll_service "github.com/EvolutionAPI/evolution-go/pkg/poll/service"
	"github.com/EvolutionAPI/evolution-go/pkg/registry"
	whatsmeow_service "github.com/EvolutionAPI/evolution-go/pkg/whatsmeow/service"
	"go.mau.fi/whatsmeow"
)

func TestStatusStructSerializesConnectedPhoneJID(t *testing.T) {
	status := StatusStruct{
		Connected: true,
		LoggedIn:  true,
		MyJid:     "5511999999999@s.whatsapp.net",
		Name:      "Avenly",
	}

	payload, err := json.Marshal(status)
	if err != nil {
		t.Fatalf("json.Marshal() error = %v", err)
	}

	var decoded struct {
		Connected bool   `json:"connected"`
		LoggedIn  bool   `json:"loggedIn"`
		MyJid     string `json:"myJid"`
		Name      string `json:"name"`
	}
	if err := json.Unmarshal(payload, &decoded); err != nil {
		t.Fatalf("json.Unmarshal() error = %v", err)
	}

	if !decoded.Connected || !decoded.LoggedIn {
		t.Fatalf("connection status = connected:%v loggedIn:%v", decoded.Connected, decoded.LoggedIn)
	}
	if decoded.MyJid != status.MyJid {
		t.Fatalf("myJid = %q, want %q", decoded.MyJid, status.MyJid)
	}
	if decoded.Name != status.Name {
		t.Fatalf("name = %q, want %q", decoded.Name, status.Name)
	}
}

// 2026-12-27: the status of an unlinked number answered with an error, and the
// owner could not open the screen that shows the QR code.
func TestStatusOfAnUnlinkedNumberIsDisconnectedNotAnError(t *testing.T) {
	const instanceId = "33333333-3333-4333-8333-333333333333"
	testConfig := &config.Config{LogDirectory: t.TempDir(), LogMaxSize: 1, LogMaxBackups: 1, LogMaxAge: 1}
	loggerWrapper := logger_wrapper.NewLoggerManager(testConfig)
	t.Cleanup(func() { _ = loggerWrapper.GetLogger(instanceId).Close() })
	svc := instances{
		clientPointer:    registry.New[*whatsmeow.Client](),
		whatsmeowService: &fakeWhatsmeowService{resumeErr: whatsmeow_service.ErrNotPaired},
		loggerWrapper:    loggerWrapper,
	}

	status, err := svc.Status(&instance_model.Instance{Id: instanceId})
	if err != nil || status == nil || status.Connected || status.LoggedIn {
		t.Fatalf("Status() = %+v, %v; want a disconnected status", status, err)
	}

	svc.whatsmeowService = &fakeWhatsmeowService{resumeErr: errors.New("database is down")}
	if _, err := svc.Status(&instance_model.Instance{Id: instanceId}); err == nil {
		t.Fatal("a real failure must stay an error")
	}
}

func TestConnectPreservesExistingConfigurationOnEmptyPayload(t *testing.T) {
	const instanceId = "11111111-1111-4111-8111-111111111111"

	repo := &fakeInstanceRepository{}
	whatsmeowSvc := &fakeWhatsmeowService{}
	testConfig := &config.Config{LogDirectory: t.TempDir(), LogMaxSize: 1, LogMaxBackups: 1, LogMaxAge: 1}
	loggerWrapper := logger_wrapper.NewLoggerManager(testConfig)

	// Registrado depois de t.TempDir(), portanto executa antes da remocao do
	// diretorio (cleanups rodam em LIFO). Connect escreve logs sincronos da
	// instancia e o arquivo aberto impede o RemoveAll do TempDir no Windows.
	t.Cleanup(func() {
		if err := loggerWrapper.GetLogger(instanceId).Close(); err != nil {
			t.Errorf("logger Close() error = %v", err)
		}
	})

	svc := instances{
		instanceRepository: repo,
		config:             testConfig,
		killChannel:        registry.New[chan bool](),
		clientPointer:      registry.New[*whatsmeow.Client](),
		whatsmeowService:   whatsmeowSvc,
		loggerWrapper:      loggerWrapper,
	}

	instance := &instance_model.Instance{
		Id:              instanceId,
		Name:            "test",
		Token:           "token",
		Events:          "MESSAGE,CONNECTION",
		Webhook:         "https://example.com/webhook",
		WebhookLocal:    "http://localhost:3000/webhook",
		RabbitmqEnable:  "enabled",
		WebSocketEnable: "disabled",
		NatsEnable:      "enabled",
	}

	updated, _, eventString, err := svc.Connect(&ConnectStruct{}, instance)
	if err != nil {
		t.Fatalf("Connect() error = %v", err)
	}

	if eventString != "MESSAGE,CONNECTION" {
		t.Fatalf("eventString = %q, want %q", eventString, "MESSAGE,CONNECTION")
	}

	if updated.Webhook != "https://example.com/webhook" {
		t.Fatalf("Webhook = %q", updated.Webhook)
	}
	if updated.WebhookLocal != "http://localhost:3000/webhook" {
		t.Fatalf("WebhookLocal = %q", updated.WebhookLocal)
	}
	if updated.RabbitmqEnable != "enabled" || updated.WebSocketEnable != "disabled" || updated.NatsEnable != "enabled" {
		t.Fatalf("queue flags changed: rabbit=%q websocket=%q nats=%q", updated.RabbitmqEnable, updated.WebSocketEnable, updated.NatsEnable)
	}
	if repo.updated == nil {
		t.Fatal("expected repository update")
	}
	if whatsmeowSvc.updatedSettingsFor != instance.Id {
		t.Fatalf("UpdateInstanceSettings called for %q, want %q", whatsmeowSvc.updatedSettingsFor, instance.Id)
	}
}

type fakeInstanceRepository struct {
	updated *instance_model.Instance
}

func (f *fakeInstanceRepository) Create(instance instance_model.Instance) (*instance_model.Instance, error) {
	return &instance, nil
}

func (f *fakeInstanceRepository) GetInstanceByID(instanceId string) (*instance_model.Instance, error) {
	return nil, nil
}

func (f *fakeInstanceRepository) GetConnectedInstanceByID(instanceId string) (*instance_model.Instance, error) {
	return nil, nil
}

func (f *fakeInstanceRepository) GetInstanceByToken(token string) (*instance_model.Instance, error) {
	return nil, nil
}

func (f *fakeInstanceRepository) GetInstanceByName(name string) (*instance_model.Instance, error) {
	return nil, nil
}

func (f *fakeInstanceRepository) Update(instance *instance_model.Instance) error {
	copy := *instance
	f.updated = &copy
	return nil
}

func (f *fakeInstanceRepository) UpdateConnected(userId string, status bool, disconnectReason string) error {
	return nil
}

func (f *fakeInstanceRepository) GetConnectionEvents(since time.Time, limit int) ([]instance_model.ConnectionEvent, error) {
	return nil, nil
}

func (f *fakeInstanceRepository) RecordConnectionEvent(instanceId string, event string, reason string) error {
	return nil
}

func (f *fakeInstanceRepository) UpdateQrcode(userId string, qr string) error {
	return nil
}

func (f *fakeInstanceRepository) UpdateProxy(userId string, proxy string) error {
	return nil
}

func (f *fakeInstanceRepository) UpdateJid(userId string, jid string) error {
	return nil
}

func (f *fakeInstanceRepository) GetAllConnectedInstances() ([]*instance_model.Instance, error) {
	return nil, nil
}

func (f *fakeInstanceRepository) GetAllConnectedInstancesByClientName(clientName string) ([]*instance_model.Instance, error) {
	return nil, nil
}

func (f *fakeInstanceRepository) GetAll(clientName string) ([]*instance_model.Instance, error) {
	return nil, nil
}

func (f *fakeInstanceRepository) Delete(instanceId string) error {
	return nil
}

func (f *fakeInstanceRepository) GetAdvancedSettings(instanceId string) (*instance_model.AdvancedSettings, error) {
	return nil, nil
}

func (f *fakeInstanceRepository) UpdateAdvancedSettings(instanceId string, settings *instance_model.AdvancedSettings) error {
	return nil
}

type fakeWhatsmeowService struct {
	resumeErr          error
	updatedSettingsFor string
}

func (f *fakeWhatsmeowService) StartClient(clientData *whatsmeow_service.ClientData) {}

func (f *fakeWhatsmeowService) ConnectOnStartup(clientName string) {}

func (f *fakeWhatsmeowService) StartInstance(instanceId string) error {
	return nil
}

func (f *fakeWhatsmeowService) ResumeInstance(instanceId string) error {
	return f.resumeErr
}

func (f *fakeWhatsmeowService) ReconnectClient(instanceId string) error {
	return nil
}

func (f *fakeWhatsmeowService) ClearInstanceCache(instanceId string, token string) error {
	return nil
}

func (f *fakeWhatsmeowService) CallWebhook(instance *instance_model.Instance, queueName string, jsonData []byte) {
}

func (f *fakeWhatsmeowService) SendToGlobalQueues(event string, jsonData []byte, userId string) {}

func (f *fakeWhatsmeowService) ForceUpdateJid(instanceId string, number string) error {
	return nil
}

func (f *fakeWhatsmeowService) UpdateInstanceSettings(instanceId string) error {
	f.updatedSettingsFor = instanceId
	return nil
}

func (f *fakeWhatsmeowService) UpdateInstanceAdvancedSettings(instanceId string) error {
	return nil
}

func (f *fakeWhatsmeowService) GetPollService() poll_service.PollService {
	return nil
}
