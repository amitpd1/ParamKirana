import 'dart:async';

import 'agent_runtime_models.dart';
import 'on_device_ai_bridge.dart';

/// Top-level on-device AI runtime contract used by `AgentOrchestrator` (B-11).
///
/// Implementations never mutate server or Drift state directly — they only
/// return a structured [AgentRuntimeResult].
abstract class AgentRuntime {
  String get runtimeName;
  AiDeviceTier get supportedTier;

  Future<AgentRuntimeResult> interpret({
    required String utterance,
    required AgentGroundingContext context,
  });

  Future<void> dispose();
}

/// Low-level on-device SLM inference engine contract (Phase 2: LiteRT-LM / llama.cpp).
///
/// Always backed by the isolated Android `:ai_engine` process in production.
abstract class OnDeviceLlmEngine {
  bool get isModelLoaded;
  String? get loadedModelId;

  Future<bool> loadModel({
    required AiModelDescriptor descriptor,
    required String localFilePath,
  });

  /// Generates grammar-constrained JSON matching the canonical agent tool schemas.
  Future<String> generateStructuredJson({
    required String systemPrompt,
    required String userPrompt,
    required String jsonSchema,
    int maxTokens = 256,
  });

  Future<void> unloadModel();
}

/// Offline-first on-device speech recognition engine (Android SpeechRecognizer / Sherpa-ONNX).
///
/// DPDP guarantee (AGENTS.md Section 14): raw voice audio stays in RAM on-device
/// and is NEVER uploaded to ParamKirana servers.
abstract class SpeechInputEngine {
  bool get isOfflineAvailable;
  Stream<SpeechTranscript> get transcripts;

  Future<bool> startListening({String locale = 'en-IN'});
  Future<void> stopListening();
  Future<void> cancel();
  void dispose();
}

/// On-demand model lifecycle manager with mandatory SHA-256 verification.
///
/// Guarantees zero model weights are bundled inside the APK (APK < 25 MB).
abstract class ModelManager {
  Future<List<AiModelDescriptor>> listAvailableModels();
  Future<bool> isModelInstalled(AiModelDescriptor descriptor);
  Future<bool> verifyModelIntegrity({
    required AiModelDescriptor descriptor,
    required String fileName,
  });
  Stream<ModelDownloadProgress> downloadModel({
    required AiModelDescriptor descriptor,
    required bool allowCellular,
  });
  Future<bool> deleteModel(String fileName);
}

/// MVP offline speech stub (no network upload; Phase 2 wires Android offline SpeechRecognizer).
class StubOfflineSpeechInputEngine implements SpeechInputEngine {
  final StreamController<SpeechTranscript> _controller =
      StreamController<SpeechTranscript>.broadcast();

  @override
  bool get isOfflineAvailable => false;

  @override
  Stream<SpeechTranscript> get transcripts => _controller.stream;

  @override
  Future<bool> startListening({String locale = 'en-IN'}) async => false;

  @override
  Future<void> stopListening() async {}

  @override
  Future<void> cancel() async {}

  @override
  void dispose() {
    unawaited(_controller.close());
  }
}

/// MVP model manager backed by [OnDeviceAiBridge] for SHA-256 verification & deletion.
///
/// Does not download or bundle any LLM weights while `ai_assistant_enabled == false`.
/// Fails closed (requires explicit `allowCellular: true`) whenever Wi-Fi status is unknown.
class NativeBridgeModelManager implements ModelManager {
  NativeBridgeModelManager({
    required OnDeviceAiBridge bridge,
    List<AiModelDescriptor> manifest = const [],
    bool Function()? isOnWifi,
  })  : _bridge = bridge,
        _manifest = List.unmodifiable(manifest),
        _isOnWifi = isOnWifi;

  static final RegExp _sha256HexRegex = RegExp(r'^[0-9a-fA-F]{64}$');

  final OnDeviceAiBridge _bridge;
  final List<AiModelDescriptor> _manifest;
  final bool Function()? _isOnWifi;

  @override
  Future<List<AiModelDescriptor>> listAvailableModels() async => _manifest;

  @override
  Future<bool> isModelInstalled(AiModelDescriptor descriptor) async {
    final installed = await _bridge.listInstalledModels();
    if (!installed.contains(descriptor.fileName)) {
      return false;
    }
    return verifyModelIntegrity(
      descriptor: descriptor,
      fileName: descriptor.fileName,
    );
  }

  @override
  Future<bool> verifyModelIntegrity({
    required AiModelDescriptor descriptor,
    required String fileName,
  }) async {
    if (fileName.trim() != descriptor.fileName.trim()) {
      return false;
    }
    if (!_sha256HexRegex.hasMatch(descriptor.sha256Hex.trim())) {
      return false;
    }
    return _bridge.verifyModelSha256(
      fileName: descriptor.fileName.trim(),
      expectedSha256Hex: descriptor.sha256Hex.trim().toLowerCase(),
    );
  }

  @override
  Stream<ModelDownloadProgress> downloadModel({
    required AiModelDescriptor descriptor,
    required bool allowCellular,
  }) async* {
    if (!_sha256HexRegex.hasMatch(descriptor.sha256Hex.trim())) {
      yield ModelDownloadProgress(
        modelId: descriptor.modelId,
        downloadedBytes: 0,
        totalBytes: descriptor.sizeBytes,
        stage: ModelDownloadStage.failed,
        errorCode: 'INVALID_SHA256_MANIFEST',
      );
      return;
    }

    // Fail closed when Wi-Fi state is unknown so cellular data is never used without consent.
    final onWifi = _isOnWifi?.call() ?? false;
    if (!onWifi && !allowCellular) {
      yield ModelDownloadProgress(
        modelId: descriptor.modelId,
        downloadedBytes: 0,
        totalBytes: descriptor.sizeBytes,
        stage: ModelDownloadStage.failed,
        errorCode: 'WIFI_REQUIRED',
      );
      return;
    }

    // MVP ships with zero model download/CDN wiring until Phase 2 pilot.
    yield ModelDownloadProgress(
      modelId: descriptor.modelId,
      downloadedBytes: 0,
      totalBytes: descriptor.sizeBytes,
      stage: ModelDownloadStage.failed,
      errorCode: 'MODEL_DOWNLOAD_DISABLED_IN_MVP',
    );
  }

  @override
  Future<bool> deleteModel(String fileName) => _bridge.deleteModel(fileName);
}
