class OwnerFeatureFlags {
  const OwnerFeatureFlags({
    this.aiAssistantEnabled = false,
    this.whatsappUpdatesEnabled = false,
  });

  /// Must default to false in MVP per PLAN.md Section 18 & AGENTS.md Section 14.
  final bool aiAssistantEnabled;
  final bool whatsappUpdatesEnabled;

  factory OwnerFeatureFlags.fromJson(Map<String, dynamic> json) {
    return OwnerFeatureFlags(
      aiAssistantEnabled: json['ai_assistant_enabled'] == true,
      whatsappUpdatesEnabled: json['whatsapp_updates_enabled'] == true,
    );
  }
}
