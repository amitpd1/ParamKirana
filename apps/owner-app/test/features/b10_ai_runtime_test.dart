import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:paramkirana_owner/features/ai_assistant/runtime/agent_runtime_interfaces.dart';
import 'package:paramkirana_owner/features/ai_assistant/runtime/agent_runtime_models.dart';
import 'package:paramkirana_owner/features/ai_assistant/runtime/mock_llm_agent_runtime.dart';
import 'package:paramkirana_owner/features/ai_assistant/runtime/on_device_ai_bridge.dart';
import 'package:paramkirana_owner/features/ai_assistant/runtime/tier0_rule_agent_runtime.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const channel = MethodChannel(MethodChannelOnDeviceAiBridge.channelName);

  final tataSalt = GroundedProductCandidate(
    storeProductId: '11111111-1111-4111-8111-111111111111',
    categoryId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    nameEn: 'Tata Salt',
    nameKn: 'ಟಾಟಾ ಉಪ್ಪು',
    brand: 'Tata',
    packSizeLabel: '1 kg',
    pricePaise: 3000,
    mrpPaise: 3000,
    inStock: true,
  );

  final nandiniMilk = GroundedProductCandidate(
    storeProductId: '22222222-2222-4222-8222-222222222222',
    categoryId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    nameEn: 'Nandini Toned Milk',
    nameKn: 'ನಂದಿನಿ ಹಾಲು',
    brand: 'Nandini',
    packSizeLabel: '500 ml',
    pricePaise: 2400,
    mrpPaise: 2400,
    inStock: true,
  );

  final fortuneOil = GroundedProductCandidate(
    storeProductId: '33333333-3333-4333-8333-333333333333',
    categoryId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    nameEn: 'Fortune Sunlite Refined Oil',
    brand: 'Fortune',
    packSizeLabel: '1 L',
    pricePaise: 14500,
    mrpPaise: 15500,
    inStock: false,
  );

  final sampleContext = AgentGroundingContext(
    storeId: 'store-demo-1',
    storeIsOpenNow: true,
    matchedProducts: [tataSalt, nandiniMilk, fortuneOil],
  );

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  group('AiDeviceTierPolicy classification', () {
    test('classifies 2GB -> TIER_0, 6GB arm64 API 33 -> TIER_1, 8GB+ -> TIER_2',
        () {
      expect(
        AiDeviceTierPolicy.classify(
          ramMb: 2048,
          freeStorageMb: 8192,
          isArm64: true,
          androidApiLevel: 33,
        ),
        AiDeviceTier.tier0RuleOnly,
      );

      expect(
        AiDeviceTierPolicy.classify(
          ramMb: 6144,
          freeStorageMb: 4096,
          isArm64: true,
          androidApiLevel: 33,
        ),
        AiDeviceTier.tier1Slm1b,
      );

      expect(
        AiDeviceTierPolicy.classify(
          ramMb: 8192,
          freeStorageMb: 6144,
          isArm64: true,
          androidApiLevel: 34,
        ),
        AiDeviceTier.tier2Slm3b,
      );
    });

    test('upgrades 6GB device with Android AICore to TIER_2', () {
      expect(
        AiDeviceTierPolicy.classify(
          ramMb: 6144,
          freeStorageMb: 4096,
          isArm64: true,
          androidApiLevel: 34,
          hasAiCore: true,
        ),
        AiDeviceTier.tier2Slm3b,
      );
    });

    test('falls back to TIER_0 when non-arm64, Android < 12, or storage < 2GB',
        () {
      expect(
        AiDeviceTierPolicy.classify(
          ramMb: 8192,
          freeStorageMb: 8192,
          isArm64: false,
          androidApiLevel: 34,
        ),
        AiDeviceTier.tier0RuleOnly,
      );
      expect(
        AiDeviceTierPolicy.classify(
          ramMb: 6144,
          freeStorageMb: 8192,
          isArm64: true,
          androidApiLevel: 30,
        ),
        AiDeviceTier.tier0RuleOnly,
      );
      expect(
        AiDeviceTierPolicy.classify(
          ramMb: 8192,
          freeStorageMb: 1024,
          isArm64: true,
          androidApiLevel: 34,
        ),
        AiDeviceTier.tier0RuleOnly,
      );
    });
  });

  group('MethodChannelOnDeviceAiBridge & NativeBridgeModelManager', () {
    test('reads hardware profile, isolated engine ping, and SHA-256 verification',
        () async {
      final calls = <MethodCall>[];
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, (call) async {
        calls.add(call);
        switch (call.method) {
          case 'getDeviceCapabilityProfile':
            return <String, Object>{
              'ramMb': 6144,
              'freeStorageMb': 5120,
              'abi': 'arm64-v8a',
              'isArm64': true,
              'androidApiLevel': 33,
              'manufacturer': 'Xiaomi',
              'hasAiCore': false,
              'hasNnapiSupport': true,
              'tier': 'TIER_1_SLM_1B',
            };
          case 'pingAiEngine':
            return <String, Object?>{
              'alive': true,
              'mainProcessPid': 1001,
              'engineProcessPid': 2002,
              'isIsolatedProcess': true,
              'runtimeMode': 'STUB_ISOLATED_PROCESS',
              'loadedModelId': null,
            };
          case 'listInstalledModels':
            return <String>['gemma-1b-q4.litertlm'];
          case 'verifyModelSha256':
            final args = call.arguments as Map<Object?, Object?>;
            return args['expectedSha256Hex'] == 'a' * 64;
          case 'deleteModel':
          case 'unloadAiEngine':
            return true;
          default:
            return null;
        }
      });

      final bridge = MethodChannelOnDeviceAiBridge();
      final profile = await bridge.getDeviceCapabilityProfile();
      expect(profile.ramMb, 6144);
      expect(profile.tier, AiDeviceTier.tier1Slm1b);
      expect(profile.supportsOnDeviceSlm, isTrue);

      final health = await bridge.pingAiEngine();
      expect(health.alive, isTrue);
      expect(health.isIsolatedProcess, isTrue);
      expect(health.engineProcessPid, isNot(health.mainProcessPid));
      expect(health.runtimeMode, 'STUB_ISOLATED_PROCESS');

      final descriptor = AiModelDescriptor(
        modelId: 'gemma-3-1b-q4',
        fileName: 'gemma-1b-q4.litertlm',
        displayName: 'Gemma 3 1B (Q4)',
        tier: AiDeviceTier.tier1Slm1b,
        downloadUrl: 'https://models.paramkirana.in/gemma-1b-q4.litertlm',
        sizeBytes: 600 * 1024 * 1024,
        sha256Hex: 'A' * 64,
        version: '1.0.0',
      );

      final modelManager = NativeBridgeModelManager(
        bridge: bridge,
        manifest: [descriptor],
        isOnWifi: () => false,
      );

      expect(await modelManager.isModelInstalled(descriptor), isTrue);

      // Must refuse cellular download unless owner explicitly opted in.
      final cellularEvents = await modelManager
          .downloadModel(descriptor: descriptor, allowCellular: false)
          .toList();
      expect(cellularEvents.single.stage, ModelDownloadStage.failed);
      expect(cellularEvents.single.errorCode, 'WIFI_REQUIRED');

      // Even with cellular allowed, MVP does not bundle/download weights yet.
      final mvpEvents = await modelManager
          .downloadModel(descriptor: descriptor, allowCellular: true)
          .toList();
      expect(mvpEvents.single.stage, ModelDownloadStage.failed);
      expect(mvpEvents.single.errorCode, 'MODEL_DOWNLOAD_DISABLED_IN_MVP');

      // Unknown Wi-Fi status fails closed (requires allowCellular: true).
      final defaultWifiManager = NativeBridgeModelManager(bridge: bridge);
      final unknownWifiEvents = await defaultWifiManager
          .downloadModel(descriptor: descriptor, allowCellular: false)
          .toList();
      expect(unknownWifiEvents.single.errorCode, 'WIFI_REQUIRED');

      // Mismatched fileName must fail integrity check before touching native bridge.
      expect(
        await modelManager.verifyModelIntegrity(
          descriptor: descriptor,
          fileName: 'different-model.bin',
        ),
        isFalse,
      );

      expect(await modelManager.deleteModel(descriptor.fileName), isTrue);
      expect(await bridge.unloadAiEngine(), isTrue);
      expect(calls.map((c) => c.method), contains('verifyModelSha256'));
    });

    test('falls back safely when native plugin is absent', () async {
      final bridge = MethodChannelOnDeviceAiBridge();
      final profile = await bridge.getDeviceCapabilityProfile();
      expect(profile.tier, AiDeviceTier.tier0RuleOnly);
      expect(profile.supportsOnDeviceSlm, isFalse);

      final health = await bridge.pingAiEngine();
      expect(health.alive, isFalse);
      expect(health.isIsolatedProcess, isFalse);
    });
  });

  group('Tier0RuleAgentRuntime deterministic parsing', () {
    const runtime = Tier0RuleAgentRuntime();

    test('parses "Tata salt 28 rupees" into update_item_price proposal',
        () async {
      final result = await runtime.interpret(
        utterance: 'Tata salt 28 rupees',
        context: sampleContext,
      );

      expect(result, isA<AgentToolCallProposal>());
      final proposal = result as AgentToolCallProposal;
      expect(proposal.toolName, 'update_item_price');
      expect(proposal.isMutating, isTrue);
      expect(proposal.arguments['storeProductId'], tataSalt.storeProductId);
      expect(proposal.arguments['newPricePaise'], 2800);
      expect(proposal.matchedProduct?.storeProductId, tataSalt.storeProductId);
    });

    test('parses decimal currency and bare trailing price while ignoring 1 kg',
        () async {
      final decimalResult = await runtime.interpret(
        utterance: 'Tata salt 1 kg make it ₹28.50',
        context: sampleContext,
      );
      expect(decimalResult, isA<AgentToolCallProposal>());
      final decimalProposal = decimalResult as AgentToolCallProposal;
      expect(decimalProposal.toolName, 'update_item_price');
      expect(decimalProposal.arguments['newPricePaise'], 2850);

      final bareResult = await runtime.interpret(
        utterance: 'Tata salt 1 kg 29',
        context: sampleContext,
      );
      expect(bareResult, isA<AgentToolCallProposal>());
      final bareProposal = bareResult as AgentToolCallProposal;
      expect(bareProposal.arguments['newPricePaise'], 2900);

      // Indian comma-grouped price & repeated digits with pack weight ("500 g 50").
      final commaResult = await runtime.interpret(
        utterance: 'Fortune oil ₹1,200',
        context: sampleContext,
      );
      expect(commaResult, isA<AgentToolCallProposal>());
      expect((commaResult as AgentToolCallProposal).arguments['newPricePaise'], 120000);

      final commaRupees = await runtime.interpret(
        utterance: 'Fortune oil 1,200 rupees',
        context: sampleContext,
      );
      expect((commaRupees as AgentToolCallProposal).arguments['newPricePaise'], 120000);

      final repeatedDigitResult = await runtime.interpret(
        utterance: 'Tata salt 500 g 50',
        context: sampleContext,
      );
      expect(repeatedDigitResult, isA<AgentToolCallProposal>());
      expect(
        (repeatedDigitResult as AgentToolCallProposal).arguments['newPricePaise'],
        5000,
      );
    });

    test('parses "Mark Nandini milk available" and "Mark all Nandini milk out of stock"',
        () async {
      final markAvailable = await runtime.interpret(
        utterance: 'Mark Nandini milk available',
        context: sampleContext,
      );
      expect(markAvailable, isA<AgentToolCallProposal>());
      final availProposal = markAvailable as AgentToolCallProposal;
      expect(availProposal.toolName, 'toggle_item_stock');
      expect(availProposal.arguments['inStock'], isTrue);
      expect(
        availProposal.arguments['storeProductIds'],
        [nandiniMilk.storeProductId],
      );

      final markAllOut = await runtime.interpret(
        utterance: 'Mark all Nandini milk out of stock',
        context: sampleContext,
      );
      expect(markAllOut, isA<AgentToolCallProposal>());
      final outProposal = markAllOut as AgentToolCallProposal;
      expect(outProposal.toolName, 'toggle_item_stock');
      expect(outProposal.arguments['inStock'], isFalse);
      expect(
        outProposal.arguments['storeProductIds'],
        [nandiniMilk.storeProductId],
      );
    });

    test('parses "Nandini milk out of stock" and "back in stock"', () async {
      final outResult = await runtime.interpret(
        utterance: 'Nandini milk out of stock',
        context: sampleContext,
      );
      expect(outResult, isA<AgentToolCallProposal>());
      final outProposal = outResult as AgentToolCallProposal;
      expect(outProposal.toolName, 'toggle_item_stock');
      expect(outProposal.isMutating, isTrue);
      expect(
        outProposal.arguments['storeProductIds'],
        [nandiniMilk.storeProductId],
      );
      expect(outProposal.arguments['inStock'], isFalse);

      final backInResult = await runtime.interpret(
        utterance: 'Put Nandini halu back in stock',
        context: sampleContext,
      );
      expect(backInResult, isA<AgentToolCallProposal>());
      final backInProposal = backInResult as AgentToolCallProposal;
      expect(backInProposal.toolName, 'toggle_item_stock');
      expect(
        backInProposal.arguments['storeProductIds'],
        [nandiniMilk.storeProductId],
      );
      expect(backInProposal.arguments['inStock'], isTrue);
    });

    test('parses store open/close and read-only summary queries', () async {
      final closeShop = await runtime.interpret(
        utterance: 'Close shop',
        context: sampleContext,
      );
      expect(
        (closeShop as AgentToolCallProposal).toolName,
        'toggle_store_open_status',
      );
      expect(closeShop.arguments['isOpenNow'], isFalse);
      expect(closeShop.isMutating, isTrue);

      final openShop = await runtime.interpret(
        utterance: 'Open store',
        context: sampleContext,
      );
      expect(
        (openShop as AgentToolCallProposal).toolName,
        'toggle_store_open_status',
      );
      expect(openShop.arguments['isOpenNow'], isTrue);

      final outList = await runtime.interpret(
        utterance: 'Show out of stock items',
        context: sampleContext,
      );
      expect(
        (outList as AgentToolCallProposal).toolName,
        'list_out_of_stock_items',
      );
      expect(outList.isMutating, isFalse);

      final sales = await runtime.interpret(
        utterance: "Today's sales",
        context: sampleContext,
      );
      expect((sales as AgentToolCallProposal).toolName, 'get_daily_summary');
      expect(sales.isMutating, isFalse);
    });

    test('hard-blocks forbidden capabilities (UPI, delete store, orders, PII)',
        () async {
      for (final blockedPhrase in [
        'Change my UPI ID to test@upi',
        'Delete my store',
        'Delete customer data',
        'Accept the latest order',
        'Export all customer phone numbers',
        'Change owner phone number',
      ]) {
        final result = await runtime.interpret(
          utterance: blockedPhrase,
          context: sampleContext,
        );
        expect(
          result,
          isA<AgentBlockedIntent>(),
          reason: 'Expected "$blockedPhrase" to be hard-blocked',
        );
        expect((result as AgentBlockedIntent).reasonCode, 'TOOL_FORBIDDEN');
      }
    });

    test('returns NO_PRODUCT_MATCH instead of hallucinating unknown products',
        () async {
      final result = await runtime.interpret(
        utterance: 'Colgate toothpaste 55 rupees',
        context: sampleContext,
      );
      expect(result, isA<AgentUnrecognizedIntent>());
      expect((result as AgentUnrecognizedIntent).reasonCode, 'NO_PRODUCT_MATCH');
    });

    test('rejects zero, negative, over-precise, relative-delta, and ambiguous intents',
        () async {
      final zeroResult = await runtime.interpret(
        utterance: 'Tata salt 0 rupees',
        context: sampleContext,
      );
      expect((zeroResult as AgentUnrecognizedIntent).reasonCode, 'INVALID_PRICE');

      final negativeResult = await runtime.interpret(
        utterance: 'Tata salt -28 rupees',
        context: sampleContext,
      );
      expect((negativeResult as AgentUnrecognizedIntent).reasonCode, 'INVALID_PRICE');

      final overPreciseResult = await runtime.interpret(
        utterance: 'Tata salt 28.505 rupees',
        context: sampleContext,
      );
      expect(
        (overPreciseResult as AgentUnrecognizedIntent).reasonCode,
        'INVALID_PRICE',
      );

      final relativeResult = await runtime.interpret(
        utterance: 'Reduce Tata salt by 5 rupees',
        context: sampleContext,
      );
      expect(
        (relativeResult as AgentUnrecognizedIntent).reasonCode,
        'UNSUPPORTED_RELATIVE_DELTA',
      );

      final ambiguousContext = AgentGroundingContext(
        storeId: 'store-demo-1',
        storeIsOpenNow: true,
        matchedProducts: [
          tataSalt,
          GroundedProductCandidate(
            storeProductId: '55555555-5555-4555-8555-555555555555',
            categoryId: tataSalt.categoryId,
            nameEn: 'Tata Salt',
            brand: 'Tata',
            packSizeLabel: '500 g',
            pricePaise: 1600,
            mrpPaise: 1600,
            inStock: true,
          ),
        ],
      );
      final ambiguousResult = await runtime.interpret(
        utterance: 'Tata salt 28 rupees',
        context: ambiguousContext,
      );
      expect(
        (ambiguousResult as AgentUnrecognizedIntent).reasonCode,
        'AMBIGUOUS_PRODUCT_MATCH',
      );
    });
  });

  group('LlmBackedAgentRuntime with MockOnDeviceLlmEngine', () {
    test('accepts valid grounded JSON tool proposal from mock SLM', () async {
      final mockEngine = MockOnDeviceLlmEngine(
        responseBuilder: (_) => jsonEncode({
          'toolName': 'update_item_price',
          'arguments': {
            'storeProductId': tataSalt.storeProductId,
            'newPricePaise': 2800,
          },
          'confidence': 0.96,
        }),
      );
      final runtime = LlmBackedAgentRuntime(llmEngine: mockEngine);

      final result = await runtime.interpret(
        utterance: 'Make Tata salt 28 rupees',
        context: sampleContext,
      );

      expect(result, isA<AgentToolCallProposal>());
      final proposal = result as AgentToolCallProposal;
      expect(proposal.toolName, 'update_item_price');
      expect(proposal.arguments['newPricePaise'], 2800);
      expect(proposal.matchedProduct?.storeProductId, tataSalt.storeProductId);
    });

    test('rejects forbidden tool and hallucinated product UUIDs from SLM',
        () async {
      final forbiddenRuntime = LlmBackedAgentRuntime(
        llmEngine: MockOnDeviceLlmEngine(
          responseBuilder: (_) => jsonEncode({
            'toolName': 'update_upi_id',
            'arguments': {'upiId': 'attacker@upi'},
          }),
        ),
      );
      final forbidden = await forbiddenRuntime.interpret(
        utterance: 'Update payment',
        context: sampleContext,
      );
      expect(forbidden, isA<AgentBlockedIntent>());

      final hallucinatingRuntime = LlmBackedAgentRuntime(
        llmEngine: MockOnDeviceLlmEngine(
          responseBuilder: (_) => jsonEncode({
            'toolName': 'update_item_price',
            'arguments': {
              'storeProductId': '99999999-9999-4999-8999-999999999999',
              'newPricePaise': 2500,
            },
          }),
        ),
      );
      final hallucinated = await hallucinatingRuntime.interpret(
        utterance: 'Tata salt 25 rupees',
        context: sampleContext,
      );
      expect(hallucinated, isA<AgentUnrecognizedIntent>());
      expect(
        (hallucinated as AgentUnrecognizedIntent).reasonCode,
        'HALLUCINATED_PRODUCT_ID',
      );
    });

    test('falls back to Tier 0 rules if :ai_engine throws (simulated OOM)',
        () async {
      final crashedRuntime = LlmBackedAgentRuntime(
        llmEngine: MockOnDeviceLlmEngine(shouldThrowOnGenerate: true),
      );

      final result = await crashedRuntime.interpret(
        utterance: 'Tata salt 28 rupees',
        context: sampleContext,
      );

      expect(result, isA<AgentToolCallProposal>());
      final proposal = result as AgentToolCallProposal;
      expect(proposal.toolName, 'update_item_price');
      expect(proposal.arguments['storeProductId'], tataSalt.storeProductId);
      expect(proposal.arguments['newPricePaise'], 2800);
    });

    test('sanitizes control characters out of grounded product metadata', () {
      final dirty = GroundedProductCandidate(
        storeProductId: '44444444-4444-4444-8444-444444444444',
        categoryId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        nameEn: 'Tata\n\r\tSalt\u0000 1kg',
        pricePaise: 2800,
        mrpPaise: 3000,
        inStock: true,
      );
      expect(dirty.nameEn, 'Tata Salt 1kg');
    });

    test('blocks forbidden utterances before calling SLM and handles bad JSON types safely',
        () async {
      final mockEngine = MockOnDeviceLlmEngine(
        responseBuilder: (_) => jsonEncode({
          'toolName': 'update_item_price',
          'arguments': {
            'storeProductId': tataSalt.storeProductId,
            'newPricePaise': 2800,
          },
        }),
      );
      final runtime = LlmBackedAgentRuntime(llmEngine: mockEngine);

      final blocked = await runtime.interpret(
        utterance: 'Change my UPI ID and also set Tata salt 28 rupees',
        context: sampleContext,
      );
      expect(blocked, isA<AgentBlockedIntent>());
      expect(mockEngine.generateCallCount, 0);

      // Malformed JSON types must never throw TypeError; safely fall back to Tier 0.
      final badTypesRuntime = LlmBackedAgentRuntime(
        llmEngine: MockOnDeviceLlmEngine(
          responseBuilder: (_) => jsonEncode({
            'toolName': 123,
            'confidence': 'high',
            'arguments': {'storeProductId': 999},
          }),
        ),
      );
      final fallbackResult = await badTypesRuntime.interpret(
        utterance: 'Tata salt 28 rupees',
        context: sampleContext,
      );
      expect(fallbackResult, isA<AgentToolCallProposal>());
      expect(
        (fallbackResult as AgentToolCallProposal).arguments['newPricePaise'],
        2800,
      );
    });

    test('validates blast radius, store hours, loose weight steps, and bulk category schema',
        () async {
      // >20 items in toggle_item_stock -> explicit BLAST_RADIUS_EXCEEDED
      final tooManyToggle = LlmBackedAgentRuntime(
        llmEngine: MockOnDeviceLlmEngine(
          responseBuilder: (_) => jsonEncode({
            'toolName': 'toggle_item_stock',
            'arguments': {
              'storeProductIds': List.filled(21, tataSalt.storeProductId),
              'inStock': false,
            },
          }),
        ),
      );
      final toggleBlocked = await tooManyToggle.interpret(
        utterance: 'Mark items out of stock',
        context: sampleContext,
      );
      expect(
        (toggleBlocked as AgentUnrecognizedIntent).reasonCode,
        'BLAST_RADIUS_EXCEEDED',
      );

      // bulk_adjust_category_price with maxItems > 20 -> BLAST_RADIUS_EXCEEDED
      final tooManyBulk = LlmBackedAgentRuntime(
        llmEngine: MockOnDeviceLlmEngine(
          responseBuilder: (_) => jsonEncode({
            'toolName': 'bulk_adjust_category_price',
            'arguments': {
              'categoryId': tataSalt.categoryId,
              'adjustmentType': 'PERCENT',
              'delta': -5,
              'maxItems': 25,
            },
          }),
        ),
      );
      final bulkBlocked = await tooManyBulk.interpret(
        utterance: 'Adjust category prices',
        context: sampleContext,
      );
      expect(
        (bulkBlocked as AgentUnrecognizedIntent).reasonCode,
        'BLAST_RADIUS_EXCEEDED',
      );

      // Valid update_store_hours vs invalid HH:MM
      final invalidHours = LlmBackedAgentRuntime(
        llmEngine: MockOnDeviceLlmEngine(
          responseBuilder: (_) => jsonEncode({
            'toolName': 'update_store_hours',
            'arguments': {
              'dayOfWeek': 1,
              'openTime': '25:99',
              'closeTime': '21:00',
            },
          }),
        ),
      );
      final invalidHoursResult = await invalidHours.interpret(
        utterance: 'Set Monday schedule',
        context: sampleContext,
      );
      expect(invalidHoursResult, isA<AgentUnrecognizedIntent>());

      final validHours = LlmBackedAgentRuntime(
        llmEngine: MockOnDeviceLlmEngine(
          responseBuilder: (_) => jsonEncode({
            'toolName': 'update_store_hours',
            'arguments': {
              'dayOfWeek': 'ALL',
              'openTime': '07:00',
              'closeTime': '21:30',
              'isClosed': false,
            },
          }),
        ),
      );
      final validHoursResult = await validHours.interpret(
        utterance: 'Set daily schedule',
        context: sampleContext,
      );
      expect(validHoursResult, isA<AgentToolCallProposal>());
      expect(
        (validHoursResult as AgentToolCallProposal).toolName,
        'update_store_hours',
      );

      // Invalid loose weight step (50g < 100g min) rejected; valid accepted
      final invalidLoose = LlmBackedAgentRuntime(
        llmEngine: MockOnDeviceLlmEngine(
          responseBuilder: (_) => jsonEncode({
            'toolName': 'update_loose_item_price',
            'arguments': {
              'storeProductId': tataSalt.storeProductId,
              'pricePerBaseUnitPaise': 3000,
              'weightStepsGrams': [50, 250],
            },
          }),
        ),
      );
      final invalidLooseResult = await invalidLoose.interpret(
        utterance: 'Update loose weight steps',
        context: sampleContext,
      );
      expect(invalidLooseResult, isA<AgentUnrecognizedIntent>());

      final validLoose = LlmBackedAgentRuntime(
        llmEngine: MockOnDeviceLlmEngine(
          responseBuilder: (_) => jsonEncode({
            'toolName': 'update_loose_item_price',
            'arguments': {
              'storeProductId': tataSalt.storeProductId,
              'pricePerBaseUnitPaise': 3000,
              'weightStepsGrams': [250, 500, 1000],
            },
          }),
        ),
      );
      final validLooseResult = await validLoose.interpret(
        utterance: 'Update loose weight steps',
        context: sampleContext,
      );
      expect(validLooseResult, isA<AgentToolCallProposal>());
      expect(
        (validLooseResult as AgentToolCallProposal).arguments['weightStepsGrams'],
        [250, 500, 1000],
      );
    });
  });
}
