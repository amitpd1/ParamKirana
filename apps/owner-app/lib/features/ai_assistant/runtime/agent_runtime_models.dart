import 'package:flutter/foundation.dart';

/// Hardware capability tiers for on-device AI inference (Spec 04 Section 2).
enum AiDeviceTier {
  tier0RuleOnly('TIER_0_RULE_ONLY'),
  tier1Slm1b('TIER_1_SLM_1B'),
  tier2Slm3b('TIER_2_SLM_3B');

  const AiDeviceTier(this.wireName);

  final String wireName;

  static AiDeviceTier fromWireName(String? raw) {
    final normalized = raw?.trim().toUpperCase();
    for (final tier in values) {
      if (tier.wireName == normalized) {
        return tier;
      }
    }
    return AiDeviceTier.tier0RuleOnly;
  }
}

/// Pure Dart mirror of Kotlin `DeviceCapabilityProfiler.classifyTier` (Spec 04 Section 2).
class AiDeviceTierPolicy {
  static const String arm64Abi = 'arm64-v8a';
  static const int minApiForSlm = 31; // Android 12
  static const int minRamTier1Mb = 3800; // Real 4 GB devices report ~3.8-4.0 GB
  static const int minRamTier2Mb = 7680; // Real 8 GB devices report ~7.5-8.0 GB
  static const int minFreeStorageSlmMb = 2048; // >= 2 GB free storage

  static AiDeviceTier classify({
    required int ramMb,
    required int freeStorageMb,
    required bool isArm64,
    required int androidApiLevel,
    bool hasAiCore = false,
  }) {
    if (!isArm64 ||
        androidApiLevel < minApiForSlm ||
        freeStorageMb < minFreeStorageSlmMb) {
      return AiDeviceTier.tier0RuleOnly;
    }
    if (ramMb >= minRamTier2Mb) {
      return AiDeviceTier.tier2Slm3b;
    }
    if (hasAiCore && ramMb >= minRamTier1Mb) {
      return AiDeviceTier.tier2Slm3b;
    }
    if (ramMb >= minRamTier1Mb) {
      return AiDeviceTier.tier1Slm1b;
    }
    return AiDeviceTier.tier0RuleOnly;
  }
}

/// Snapshot of device hardware capabilities reported by Kotlin `DeviceCapabilityProfiler`.
@immutable
class DeviceCapabilityProfile {
  const DeviceCapabilityProfile({
    required this.ramMb,
    required this.freeStorageMb,
    required this.abi,
    required this.isArm64,
    required this.androidApiLevel,
    required this.manufacturer,
    required this.hasAiCore,
    required this.hasNnapiSupport,
    required this.tier,
  });

  const DeviceCapabilityProfile.fallbackTier0()
      : ramMb = 0,
        freeStorageMb = 0,
        abi = 'unknown',
        isArm64 = false,
        androidApiLevel = 0,
        manufacturer = 'Unknown',
        hasAiCore = false,
        hasNnapiSupport = false,
        tier = AiDeviceTier.tier0RuleOnly;

  final int ramMb;
  final int freeStorageMb;
  final String abi;
  final bool isArm64;
  final int androidApiLevel;
  final String manufacturer;
  final bool hasAiCore;
  final bool hasNnapiSupport;
  final AiDeviceTier tier;

  bool get supportsOnDeviceSlm => tier != AiDeviceTier.tier0RuleOnly;

  factory DeviceCapabilityProfile.fromMap(Map<Object?, Object?>? raw) {
    if (raw == null) {
      return const DeviceCapabilityProfile.fallbackTier0();
    }
    final ramMb = (raw['ramMb'] as num?)?.toInt() ?? 0;
    final freeStorageMb = (raw['freeStorageMb'] as num?)?.toInt() ?? 0;
    final abi = (raw['abi'] as String?)?.trim().isNotEmpty == true
        ? (raw['abi'] as String).trim()
        : 'unknown';
    final isArm64 = raw['isArm64'] == true ||
        abi.toLowerCase() == AiDeviceTierPolicy.arm64Abi;
    final androidApiLevel = (raw['androidApiLevel'] as num?)?.toInt() ?? 0;
    final manufacturer =
        (raw['manufacturer'] as String?)?.trim().isNotEmpty == true
            ? (raw['manufacturer'] as String).trim()
            : 'Unknown';
    final hasAiCore = raw['hasAiCore'] == true;
    final hasNnapiSupport = raw['hasNnapiSupport'] == true;
    final rawTier = raw['tier'] as String?;
    final tier = rawTier != null && rawTier.trim().isNotEmpty
        ? AiDeviceTier.fromWireName(rawTier)
        : AiDeviceTierPolicy.classify(
            ramMb: ramMb,
            freeStorageMb: freeStorageMb,
            isArm64: isArm64,
            androidApiLevel: androidApiLevel,
            hasAiCore: hasAiCore,
          );

    return DeviceCapabilityProfile(
      ramMb: ramMb,
      freeStorageMb: freeStorageMb,
      abi: abi,
      isArm64: isArm64,
      androidApiLevel: androidApiLevel,
      manufacturer: manufacturer,
      hasAiCore: hasAiCore,
      hasNnapiSupport: hasNnapiSupport,
      tier: tier,
    );
  }

  Map<String, Object> toMap() => {
        'ramMb': ramMb,
        'freeStorageMb': freeStorageMb,
        'abi': abi,
        'isArm64': isArm64,
        'androidApiLevel': androidApiLevel,
        'manufacturer': manufacturer,
        'hasAiCore': hasAiCore,
        'hasNnapiSupport': hasNnapiSupport,
        'tier': tier.wireName,
      };
}

/// Health snapshot of the isolated Android `:ai_engine` service process.
@immutable
class AiEngineHealthStatus {
  const AiEngineHealthStatus({
    required this.alive,
    required this.mainProcessPid,
    required this.engineProcessPid,
    required this.isIsolatedProcess,
    required this.runtimeMode,
    this.loadedModelId,
  });

  const AiEngineHealthStatus.unavailable()
      : alive = false,
        mainProcessPid = 0,
        engineProcessPid = null,
        isIsolatedProcess = false,
        runtimeMode = 'UNAVAILABLE',
        loadedModelId = null;

  final bool alive;
  final int mainProcessPid;
  final int? engineProcessPid;
  final bool isIsolatedProcess;
  final String runtimeMode;
  final String? loadedModelId;

  factory AiEngineHealthStatus.fromMap(Map<Object?, Object?>? raw) {
    if (raw == null) {
      return const AiEngineHealthStatus.unavailable();
    }
    return AiEngineHealthStatus(
      alive: raw['alive'] == true,
      mainProcessPid: (raw['mainProcessPid'] as num?)?.toInt() ?? 0,
      engineProcessPid: (raw['engineProcessPid'] as num?)?.toInt(),
      isIsolatedProcess: raw['isIsolatedProcess'] == true,
      runtimeMode: (raw['runtimeMode'] as String?)?.trim().isNotEmpty == true
          ? (raw['runtimeMode'] as String).trim()
          : 'UNKNOWN',
      loadedModelId: (raw['loadedModelId'] as String?)?.trim().isNotEmpty == true
          ? (raw['loadedModelId'] as String).trim()
          : null,
    );
  }
}

/// Canonical AI tool registry & policy bounds mirroring `packages/shared/src/agent-tools.ts`.
class AgentToolRegistry {
  static const int maxBulkItemsPerAction = 20;
  static const int singleItemHighRiskDeltaPercent = 50;
  static const int bulkHighRiskDeltaPercent = 30;
  static const int maxMutationsPerFiveMin = 30;
  static const int looseWeightStepMinGrams = 100;
  static const int looseWeightStepMaxGrams = 10000;
  static const int maxGroundingCandidates = 5;

  static const Set<String> readOnlyTools = {
    'search_store_items',
    'search_master_catalog',
    'list_out_of_stock_items',
    'get_store_hours',
    'get_daily_summary',
  };

  static const Set<String> mutatingTools = {
    'update_item_price',
    'toggle_item_stock',
    'bulk_adjust_category_price',
    'add_item_from_master',
    'update_loose_item_price',
    'update_store_hours',
    'toggle_store_open_status',
  };

  /// Hard-blocked tools (Spec 04 Section 4.3 & AGENTS.md Section 14).
  static const Set<String> forbiddenTools = {
    'update_upi_id',
    'update_payout_details',
    'change_owner_phone',
    'manage_staff_roles',
    'delete_store',
    'suspend_store',
    'accept_order',
    'reject_order',
    'edit_order_items',
    'export_customer_pii',
  };

  static bool isReadOnlyTool(String toolName) =>
      readOnlyTools.contains(toolName);

  static bool isMutatingTool(String toolName) =>
      mutatingTools.contains(toolName);

  static bool isForbiddenTool(String toolName) =>
      forbiddenTools.contains(toolName);

  static bool isAllowedTool(String toolName) =>
      isReadOnlyTool(toolName) || isMutatingTool(toolName);
}

/// Sanitized minimal product record passed into on-device AI grounding context.
///
/// Spec 04 Layer 4: strip control characters and NEVER include customer PII.
@immutable
class GroundedProductCandidate {
  GroundedProductCandidate({
    required this.storeProductId,
    required this.categoryId,
    required String nameEn,
    String? nameKn,
    String? brand,
    String? packSizeLabel,
    this.imageUrl,
    required this.pricePaise,
    required this.mrpPaise,
    this.unitType = 'PACKED',
    required this.inStock,
  })  : nameEn = sanitizePromptText(nameEn),
        nameKn = nameKn == null ? null : sanitizePromptText(nameKn),
        brand = brand == null ? null : sanitizePromptText(brand),
        packSizeLabel =
            packSizeLabel == null ? null : sanitizePromptText(packSizeLabel);

  final String storeProductId;
  final String categoryId;
  final String nameEn;
  final String? nameKn;
  final String? brand;
  final String? packSizeLabel;
  final String? imageUrl;
  final int pricePaise;
  final int mrpPaise;
  final String unitType;
  final bool inStock;

  Map<String, Object?> toPromptJson() => {
        'id': storeProductId,
        'name': nameEn,
        if (packSizeLabel != null && packSizeLabel!.isNotEmpty)
          'pack': packSizeLabel,
        'pricePaise': pricePaise,
        'mrpPaise': mrpPaise,
        'inStock': inStock,
      };
}

/// Compact local grounding context for an AI runtime interpretation call.
///
/// Contains ONLY store catalog/status fields — NEVER customer names, notes, or addresses.
@immutable
class AgentGroundingContext {
  const AgentGroundingContext({
    required this.storeId,
    required this.storeIsOpenNow,
    this.matchedProducts = const [],
  });

  final String storeId;
  final bool storeIsOpenNow;
  final List<GroundedProductCandidate> matchedProducts;

  List<GroundedProductCandidate> get boundedProducts =>
      matchedProducts.length <= AgentToolRegistry.maxGroundingCandidates
          ? matchedProducts
          : matchedProducts.sublist(0, AgentToolRegistry.maxGroundingCandidates);
}

/// Structured result emitted by an [AgentRuntime].
///
/// Mutating tool calls are ALWAYS returned as proposals — never executed directly.
sealed class AgentRuntimeResult {
  const AgentRuntimeResult();
}

/// Proposed tool invocation (either read-only or Two-Phase Commit mutating draft).
@immutable
class AgentToolCallProposal extends AgentRuntimeResult {
  const AgentToolCallProposal({
    required this.toolName,
    required this.arguments,
    required this.isMutating,
    required this.confidence,
    this.matchedProduct,
    this.reasoning,
  });

  final String toolName;
  final Map<String, Object?> arguments;
  final bool isMutating;
  final double confidence;
  final GroundedProductCandidate? matchedProduct;
  final String? reasoning;
}

/// Explicitly blocked request matching a hard-forbidden capability (Spec 04 Section 4.3).
@immutable
class AgentBlockedIntent extends AgentRuntimeResult {
  const AgentBlockedIntent({
    required this.reasonCode,
    this.attemptedCapability,
  });

  final String reasonCode;
  final String? attemptedCapability;
}

/// Utterance could not be mapped safely to an allowed tool or grounded store product.
@immutable
class AgentUnrecognizedIntent extends AgentRuntimeResult {
  const AgentUnrecognizedIntent({
    required this.reasonCode,
    this.originalUtterance,
  });

  final String reasonCode;
  final String? originalUtterance;
}

/// Metadata for an on-demand downloadable AI model (never bundled in APK).
@immutable
class AiModelDescriptor {
  const AiModelDescriptor({
    required this.modelId,
    required this.fileName,
    required this.displayName,
    required this.tier,
    required this.downloadUrl,
    required this.sizeBytes,
    required this.sha256Hex,
    required this.version,
    this.quantization = 'Q4_K_M',
  });

  final String modelId;
  final String fileName;
  final String displayName;
  final AiDeviceTier tier;
  final String downloadUrl;
  final int sizeBytes;
  final String sha256Hex;
  final String version;
  final String quantization;
}

enum ModelDownloadStage {
  idle,
  downloading,
  verifying,
  ready,
  failed,
}

@immutable
class ModelDownloadProgress {
  const ModelDownloadProgress({
    required this.modelId,
    required this.downloadedBytes,
    required this.totalBytes,
    required this.stage,
    this.errorCode,
  });

  final String modelId;
  final int downloadedBytes;
  final int totalBytes;
  final ModelDownloadStage stage;
  final String? errorCode;

  double get fraction =>
      totalBytes <= 0 ? 0.0 : (downloadedBytes / totalBytes).clamp(0.0, 1.0);
}

@immutable
class SpeechTranscript {
  const SpeechTranscript({
    required this.text,
    required this.locale,
    required this.isFinal,
    this.confidence = 1.0,
  });

  final String text;
  final String locale;
  final bool isFinal;
  final double confidence;
}

/// Strips ASCII control characters and collapses whitespace for prompt safety.
String sanitizePromptText(String input, {int maxLength = 500}) {
  final cleaned = input
      .replaceAll(RegExp(r'[\x00-\x1F\x7F]'), ' ')
      .replaceAll(RegExp(r'\s+'), ' ')
      .trim();
  if (cleaned.length <= maxLength) {
    return cleaned;
  }
  return cleaned.substring(0, maxLength);
}
