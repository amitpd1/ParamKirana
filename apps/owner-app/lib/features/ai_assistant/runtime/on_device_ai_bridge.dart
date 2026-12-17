import 'package:flutter/services.dart';

import 'agent_runtime_models.dart';

/// Platform channel bridge to Kotlin `DeviceCapabilityProfiler` and the isolated
/// `:ai_engine` Android Service (`com.paramkirana/on_device_ai`).
abstract class OnDeviceAiBridge {
  Future<DeviceCapabilityProfile> getDeviceCapabilityProfile();
  Future<AiEngineHealthStatus> pingAiEngine();
  Future<bool> verifyModelSha256({
    required String fileName,
    required String expectedSha256Hex,
  });
  Future<List<String>> listInstalledModels();
  Future<bool> deleteModel(String fileName);
  Future<bool> unloadAiEngine();
}

class MethodChannelOnDeviceAiBridge implements OnDeviceAiBridge {
  MethodChannelOnDeviceAiBridge({MethodChannel? channel})
      : _channel = channel ?? const MethodChannel(channelName);

  static const String channelName = 'com.paramkirana/on_device_ai';

  final MethodChannel _channel;

  @override
  Future<DeviceCapabilityProfile> getDeviceCapabilityProfile() async {
    try {
      final raw = await _channel.invokeMethod<Map<Object?, Object?>>(
        'getDeviceCapabilityProfile',
      );
      return DeviceCapabilityProfile.fromMap(raw);
    } on MissingPluginException {
      return const DeviceCapabilityProfile.fallbackTier0();
    } on PlatformException {
      return const DeviceCapabilityProfile.fallbackTier0();
    }
  }

  @override
  Future<AiEngineHealthStatus> pingAiEngine() async {
    try {
      final raw = await _channel.invokeMethod<Map<Object?, Object?>>(
        'pingAiEngine',
      );
      return AiEngineHealthStatus.fromMap(raw);
    } on MissingPluginException {
      return const AiEngineHealthStatus.unavailable();
    } on PlatformException {
      return const AiEngineHealthStatus.unavailable();
    }
  }

  @override
  Future<bool> verifyModelSha256({
    required String fileName,
    required String expectedSha256Hex,
  }) async {
    try {
      final ok = await _channel.invokeMethod<bool>(
        'verifyModelSha256',
        <String, Object>{
          'fileName': fileName,
          'expectedSha256Hex': expectedSha256Hex,
        },
      );
      return ok ?? false;
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    }
  }

  @override
  Future<List<String>> listInstalledModels() async {
    try {
      final raw = await _channel.invokeMethod<List<Object?>>(
        'listInstalledModels',
      );
      if (raw == null) return const [];
      return raw.whereType<String>().toList(growable: false);
    } on MissingPluginException {
      return const [];
    } on PlatformException {
      return const [];
    }
  }

  @override
  Future<bool> deleteModel(String fileName) async {
    try {
      final deleted = await _channel.invokeMethod<bool>(
        'deleteModel',
        <String, Object>{'fileName': fileName},
      );
      return deleted ?? false;
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    }
  }

  @override
  Future<bool> unloadAiEngine() async {
    try {
      final ok = await _channel.invokeMethod<bool>('unloadAiEngine');
      return ok ?? false;
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    }
  }
}
