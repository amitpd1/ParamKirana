import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/config/app_config.dart';
import '../../core/providers/app_providers.dart';
import '../ai_assistant/ai_assistant_sheet.dart';
import 'dpdp_privacy_screen.dart';
import 'edit_shop_profile_screen.dart';

class MoreTabView extends ConsumerWidget {
  const MoreTabView({
    super.key,
    required this.onOpenBatteryGuide,
  });

  static const String supportPhoneNumber = '+918045681234';

  final VoidCallback onOpenBatteryGuide;

  Future<void> _callSupport(BuildContext context, WidgetRef ref) async {
    final l10n = AppLocalizations.of(context)!;
    final launched = await ref
        .read(orderShareServiceProvider)
        .dialPhoneNumber(supportPhoneNumber);
    if (!context.mounted) return;
    if (!launched) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(l10n.moreSupportCopiedToast(supportPhoneNumber)),
          ),
        );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final authState = ref.watch(authControllerProvider);
    final flags = ref.watch(featureFlagsProvider);
    final store = authState.storeOverview?.store;
    final maskedPhone = authState.session?.user.phoneMasked ?? '';

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
      children: [
        // Shop summary header
        Card(
          margin: EdgeInsets.zero,
          color: const Color(0xFFF0FDFA),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                const CircleAvatar(
                  radius: 26,
                  backgroundColor: Color(0xFF0F766E),
                  foregroundColor: Colors.white,
                  child: Icon(Icons.storefront, size: 28),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        store?.name ?? l10n.appTitle,
                        style: const TextStyle(
                          fontSize: 19,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        AppConfig.storeDisplayLink(store?.slug ?? 'my-kirana'),
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: Color(0xFF115E59),
                        ),
                      ),
                      if (maskedPhone.isNotEmpty) ...[
                        const SizedBox(height: 2),
                        Text(
                          maskedPhone,
                          style: TextStyle(
                            fontSize: 14,
                            color:
                                Theme.of(context).colorScheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),

        // Edit Shop Details
        _MoreMenuTile(
          tileKey: const Key('more_edit_shop_tile'),
          icon: Icons.edit_note,
          iconColor: const Color(0xFF0F766E),
          title: l10n.moreEditShopTitle,
          subtitle: l10n.moreEditShopSubtitle,
          onTap: () {
            unawaited(
              Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => const EditShopProfileScreen(),
                ),
              ),
            );
          },
        ),
        const SizedBox(height: 8),

        // Keep Alerts Working (OEM Battery Guide)
        _MoreMenuTile(
          tileKey: const Key('more_keep_alerts_working_button'),
          icon: Icons.notifications_active,
          iconColor: const Color(0xFFC2410C),
          title: l10n.alertsGuideTitle,
          subtitle: l10n.moreAlertsSubtitle,
          onTap: onOpenBatteryGuide,
        ),
        const SizedBox(height: 8),

        // AI Assistant entry point is strictly gated behind ai_assistant_enabled (false in MVP).
        if (flags.aiAssistantEnabled) ...[
          _MoreMenuTile(
            tileKey: const Key('more_ai_assistant_tile'),
            icon: Icons.auto_awesome,
            iconColor: const Color(0xFF0F766E),
            title: l10n.aiAssistantTitle,
            subtitle: l10n.moreAiAssistantSubtitle,
            onTap: () => unawaited(showAiAssistantSheet(context, ref)),
          ),
          const SizedBox(height: 8),
        ],

        // Language Picker
        Card(
          margin: EdgeInsets.zero,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.moreLanguageTitle,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 10,
                  children: [
                    ChoiceChip(
                      key: const Key('more_lang_en'),
                      label: Text(l10n.authLanguageEnglish),
                      selected: authState.localeCode == 'en',
                      onSelected: (_) => unawaited(
                        ref
                            .read(authControllerProvider.notifier)
                            .selectLocale('en'),
                      ),
                    ),
                    ChoiceChip(
                      key: const Key('more_lang_kn'),
                      label: Text(l10n.authLanguageKannada),
                      selected: authState.localeCode == 'kn',
                      onSelected: (_) => unawaited(
                        ref
                            .read(authControllerProvider.notifier)
                            .selectLocale('kn'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 8),

        // Call Support
        _MoreMenuTile(
          tileKey: const Key('more_call_support_tile'),
          icon: Icons.support_agent,
          iconColor: const Color(0xFF15803D),
          title: l10n.moreCallSupportTitle,
          subtitle: l10n.moreCallSupportSubtitle(supportPhoneNumber),
          onTap: () => unawaited(_callSupport(context, ref)),
        ),
        const SizedBox(height: 8),

        // 60-Second Help Videos Placeholder
        _MoreMenuTile(
          tileKey: const Key('more_help_videos_tile'),
          icon: Icons.play_circle_outline,
          iconColor: const Color(0xFF1D4ED8),
          title: l10n.moreHelpVideosTitle,
          subtitle: l10n.moreHelpVideosSubtitle,
          onTap: null,
        ),
        const SizedBox(height: 8),

        // DPDP Data & Privacy Controls
        _MoreMenuTile(
          tileKey: const Key('more_privacy_tile'),
          icon: Icons.shield_outlined,
          iconColor: const Color(0xFF374151),
          title: l10n.morePrivacyTitle,
          subtitle: l10n.morePrivacySubtitle,
          onTap: () {
            unawaited(
              Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => const DpdpPrivacyScreen(),
                ),
              ),
            );
          },
        ),
        const SizedBox(height: 20),

        // Log Out
        OutlinedButton.icon(
          key: const Key('more_logout_button'),
          style: OutlinedButton.styleFrom(
            foregroundColor: Colors.red.shade700,
            side: BorderSide(color: Colors.red.shade300),
            minimumSize: const Size.fromHeight(52),
          ),
          onPressed: () {
            unawaited(ref.read(authControllerProvider.notifier).logout());
          },
          icon: const Icon(Icons.logout),
          label: Text(l10n.moreLogoutButton),
        ),
      ],
    );
  }
}

class _MoreMenuTile extends StatelessWidget {
  const _MoreMenuTile({
    required this.tileKey,
    required this.icon,
    required this.iconColor,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final Key tileKey;
  final IconData icon;
  final Color iconColor;
  final String title;
  final String subtitle;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: EdgeInsets.zero,
      child: ListTile(
        key: tileKey,
        minVerticalPadding: 14,
        leading: CircleAvatar(
          backgroundColor: iconColor.withValues(alpha: 0.12),
          foregroundColor: iconColor,
          child: Icon(icon),
        ),
        title: Text(
          title,
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
        ),
        subtitle: Text(
          subtitle,
          style: const TextStyle(fontSize: 14),
        ),
        trailing: onTap != null ? const Icon(Icons.chevron_right) : null,
        onTap: onTap,
      ),
    );
  }
}
