import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/formatters/indian_formatters.dart';
import '../../core/providers/app_providers.dart';
import 'auth_controller.dart';
import 'sms_retriever_service.dart';

class AuthScreen extends ConsumerStatefulWidget {
  const AuthScreen({super.key});

  @override
  ConsumerState<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends ConsumerState<AuthScreen> {
  final _phoneController = TextEditingController();
  final _otpController = TextEditingController();

  SmsRetrieverService? _smsRetriever;
  bool _consentAccepted = false;
  String? _localValidationError;
  Timer? _resendTimer;
  int _resendSecondsRemaining = 0;

  @override
  void dispose() {
    _resendTimer?.cancel();
    _smsRetriever?.cancel();
    _phoneController.dispose();
    _otpController.dispose();
    super.dispose();
  }

  void _startResendCooldown() {
    _resendTimer?.cancel();
    setState(() => _resendSecondsRemaining = 30);
    _resendTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      if (_resendSecondsRemaining <= 1) {
        timer.cancel();
        setState(() => _resendSecondsRemaining = 0);
      } else {
        setState(() => _resendSecondsRemaining -= 1);
      }
    });
  }

  Future<void> _startSmsAutoRead() async {
    final retriever = ref.read(smsRetrieverProvider);
    _smsRetriever = retriever;
    final code = await retriever.listenForOtpCode();
    if (!mounted || code == null) {
      return;
    }
    _otpController.text = code;
    await _handleVerifyOtp();
  }

  Future<void> _handleRequestOtp() async {
    final l10n = AppLocalizations.of(context)!;
    final normalized = normalizeIndianPhone(_phoneController.text);
    if (normalized == null) {
      setState(() => _localValidationError = l10n.authPhoneValidationError);
      return;
    }
    if (!_consentAccepted) {
      setState(() => _localValidationError = l10n.authConsentRequiredError);
      return;
    }

    setState(() => _localValidationError = null);
    final ok = await ref
        .read(authControllerProvider.notifier)
        .requestOtp(_phoneController.text);
    if (ok && mounted) {
      _otpController.clear();
      _startResendCooldown();
      unawaited(_startSmsAutoRead());
    }
  }

  Future<void> _handleVerifyOtp() async {
    final l10n = AppLocalizations.of(context)!;
    final code = _otpController.text.trim();
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      setState(() => _localValidationError = l10n.authOtpValidationError);
      return;
    }

    setState(() => _localValidationError = null);
    await ref.read(authControllerProvider.notifier).verifyOtp(code: code);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final authState = ref.watch(authControllerProvider);
    final theme = Theme.of(context);
    final displayError = _localValidationError ?? authState.errorMessage;

    return Scaffold(
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(
                      color: theme.colorScheme.primaryContainer,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Icon(
                      Icons.storefront_rounded,
                      size: 28,
                      color: theme.colorScheme.onPrimaryContainer,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      l10n.appTitle,
                      style: theme.textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              Text(
                l10n.authWelcomeTitle,
                style: theme.textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                l10n.authWelcomeSubtitle,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
              const SizedBox(height: 20),
              Text(
                l10n.authLanguageLabel,
                style: theme.textTheme.labelLarge,
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 12,
                runSpacing: 8,
                children: [
                  ChoiceChip(
                    key: const Key('lang_chip_en'),
                    label: Text(l10n.authLanguageEnglish),
                    selected: authState.localeCode == 'en',
                    onSelected: (_) {
                      ref
                          .read(authControllerProvider.notifier)
                          .selectLocale('en');
                    },
                  ),
                  ChoiceChip(
                    key: const Key('lang_chip_kn'),
                    label: Text(l10n.authLanguageKannada),
                    selected: authState.localeCode == 'kn',
                    onSelected: (_) {
                      ref
                          .read(authControllerProvider.notifier)
                          .selectLocale('kn');
                    },
                  ),
                ],
              ),
              const SizedBox(height: 24),
              if (!authState.isOtpStep)
                _buildPhoneStep(l10n, authState, theme)
              else
                _buildOtpStep(l10n, authState, theme),
              if (displayError != null) ...[
                const SizedBox(height: 16),
                Container(
                  key: const Key('auth_error_banner'),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.errorContainer,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(
                    displayError,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: theme.colorScheme.onErrorContainer,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildPhoneStep(
    AppLocalizations l10n,
    AuthState authState,
    ThemeData theme,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TextField(
          key: const Key('auth_phone_input'),
          controller: _phoneController,
          keyboardType: TextInputType.phone,
          maxLength: 10,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
          decoration: InputDecoration(
            labelText: l10n.authPhoneLabel,
            hintText: l10n.authPhoneHint,
            prefixText: '+91 ',
            border: const OutlineInputBorder(),
            counterText: '',
          ),
        ),
        const SizedBox(height: 16),
        CheckboxListTile(
          key: const Key('auth_consent_checkbox'),
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          value: _consentAccepted,
          onChanged: authState.isBusy
              ? null
              : (checked) {
                  setState(() {
                    _consentAccepted = checked == true;
                    _localValidationError = null;
                  });
                },
          title: Text(
            l10n.authConsentLabel,
            style: theme.textTheme.bodyMedium,
          ),
        ),
        const SizedBox(height: 20),
        SizedBox(
          height: 54,
          child: FilledButton(
            key: const Key('auth_send_otp_button'),
            onPressed: authState.isBusy ? null : _handleRequestOtp,
            child: Text(
              authState.isBusy ? l10n.authSendingOtp : l10n.authSendOtpButton,
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildOtpStep(
    AppLocalizations l10n,
    AuthState authState,
    ThemeData theme,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          l10n.authOtpTitle,
          style: theme.textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.bold,
          ),
        ),
        const SizedBox(height: 6),
        Text(
          l10n.authOtpSubtitle(authState.otpPhoneMasked ?? 'XXXXXX'),
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: 16),
        TextField(
          key: const Key('auth_otp_input'),
          controller: _otpController,
          keyboardType: TextInputType.number,
          maxLength: 6,
          autofocus: true,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          style: const TextStyle(
            fontSize: 22,
            letterSpacing: 6,
            fontWeight: FontWeight.bold,
          ),
          decoration: InputDecoration(
            labelText: l10n.authOtpLabel,
            border: const OutlineInputBorder(),
            counterText: '',
          ),
        ),
        const SizedBox(height: 8),
        Text(
          l10n.authSmsAutoReadHint,
          style: theme.textTheme.bodySmall?.copyWith(
            fontSize: 14,
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: 20),
        SizedBox(
          height: 54,
          child: FilledButton(
            key: const Key('auth_verify_otp_button'),
            onPressed: authState.isBusy ? null : _handleVerifyOtp,
            child: Text(
              authState.isBusy
                  ? l10n.authVerifyingOtp
                  : l10n.authVerifyOtpButton,
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
            ),
          ),
        ),
        const SizedBox(height: 12),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            TextButton(
              key: const Key('auth_change_phone_button'),
              onPressed: authState.isBusy
                  ? null
                  : () {
                      _resendTimer?.cancel();
                      ref.read(smsRetrieverProvider).cancel();
                      ref
                          .read(authControllerProvider.notifier)
                          .resetToPhoneEntry();
                      setState(() => _localValidationError = null);
                    },
              child: Text(l10n.authChangePhoneButton),
            ),
            TextButton(
              key: const Key('auth_resend_otp_button'),
              onPressed: (authState.isBusy || _resendSecondsRemaining > 0)
                  ? null
                  : _handleRequestOtp,
              child: Text(
                _resendSecondsRemaining > 0
                    ? l10n.authResendOtpIn(_resendSecondsRemaining)
                    : l10n.authResendOtpButton,
              ),
            ),
          ],
        ),
      ],
    );
  }
}
