import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'core/feature_flags.dart';

final featureFlagsProvider = Provider<OwnerFeatureFlags>(
  (ref) => const OwnerFeatureFlags(aiAssistantEnabled: false),
);

class ParamKiranaOwnerApp extends ConsumerWidget {
  const ParamKiranaOwnerApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final flags = ref.watch(featureFlagsProvider);
    return MaterialApp(
      title: 'ParamKirana Owner',
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF0F766E)),
        useMaterial3: true,
        textTheme: const TextTheme(
          bodyMedium: TextStyle(fontSize: 16),
          labelLarge: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
        ),
      ),
      home: OwnerHomeShell(flags: flags),
    );
  }
}

class OwnerHomeShell extends StatefulWidget {
  const OwnerHomeShell({super.key, required this.flags});

  final OwnerFeatureFlags flags;

  @override
  State<OwnerHomeShell> createState() => _OwnerHomeShellState();
}

class _OwnerHomeShellState extends State<OwnerHomeShell> {
  int _selectedIndex = 0;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('ParamKirana Owner'),
        actions: const [
          Padding(
            padding: EdgeInsets.symmetric(horizontal: 12),
            child: Chip(label: Text('Online')),
          ),
        ],
      ),
      body: IndexedStack(
        index: _selectedIndex,
        children: const [
          Center(child: Text('Orders Inbox')),
          Center(child: Text('Items Catalog')),
          Center(child: Text('Share Shop & QR')),
          Center(child: Text('More Settings')),
        ],
      ),
      // AI Assistant entry point is strictly gated by ai_assistant_enabled (false in MVP)
      floatingActionButton: widget.flags.aiAssistantEnabled
          ? FloatingActionButton.extended(
              key: const Key('ai_assistant_fab'),
              onPressed: () {},
              icon: const Icon(Icons.mic),
              label: const Text('Assistant'),
            )
          : null,
      bottomNavigationBar: NavigationBar(
        selectedIndex: _selectedIndex,
        onDestinationSelected: (idx) => setState(() => _selectedIndex = idx),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.receipt_long), label: 'Orders'),
          NavigationDestination(icon: Icon(Icons.inventory_2), label: 'Items'),
          NavigationDestination(icon: Icon(Icons.qr_code_2), label: 'Share'),
          NavigationDestination(icon: Icon(Icons.more_horiz), label: 'More'),
        ],
      ),
    );
  }
}
