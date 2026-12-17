import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'agent_runtime_interfaces.dart';
import 'agent_runtime_models.dart';
import 'on_device_ai_bridge.dart';
import 'tier0_rule_agent_runtime.dart';

/// Platform bridge to Kotlin `DeviceCapabilityProfiler` and isolated `:ai_engine` Service.
final onDeviceAiBridgeProvider = Provider<OnDeviceAiBridge>(
  (ref) => MethodChannelOnDeviceAiBridge(),
);

/// On-demand model manager (verifies SHA-256 via native bridge; zero bundled weights).
final aiModelManagerProvider = Provider<ModelManager>(
  (ref) => NativeBridgeModelManager(
    bridge: ref.watch(onDeviceAiBridgeProvider),
  ),
);

/// Offline-only speech engine stub (zero cloud audio upload).
final speechInputEngineProvider = Provider<SpeechInputEngine>((ref) {
  final engine = StubOfflineSpeechInputEngine();
  ref.onDispose(engine.dispose);
  return engine;
});

/// Default MVP on-device agent runtime: Tier 0 deterministic rule engine (0 MB weights).
final agentRuntimeProvider = Provider<AgentRuntime>((ref) {
  const runtime = Tier0RuleAgentRuntime();
  ref.onDispose(() {
    unawaited(runtime.dispose());
  });
  return runtime;
});

/// Cached hardware capability profile for the current device.
final deviceCapabilityProfileProvider =
    FutureProvider<DeviceCapabilityProfile>((ref) {
  return ref.watch(onDeviceAiBridgeProvider).getDeviceCapabilityProfile();
});
