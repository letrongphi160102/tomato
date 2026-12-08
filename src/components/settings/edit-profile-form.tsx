'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Camera, CheckCircle2, Loader2, Trash2 } from 'lucide-react';

import { UserAvatar } from '@/components/profile/user-avatar';

const AvatarCropModal = dynamic(
  () => import('@/components/profile/avatar-crop-modal').then((m) => m.AvatarCropModal),
  { ssr: false },
);
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authFetch } from '@/lib/auth-client';
import { translateApiError, translateFieldDetails } from '@/lib/i18n/error-translator';
import { formatLocalizedDate } from '@/lib/i18n/formatters';
import { useI18n } from '@/lib/i18n/locale-context';
import { BIO_MAX_LENGTH } from '@/modules/profile/handle';
import type { OwnProfileDto } from '@/modules/profile/profile.service';

export interface EditProfileFormProps {
  readonly initialProfile: OwnProfileDto;
}

const MAX_CLIENT_AVATAR_BYTES = 10 * 1024 * 1024;
const ALLOWED_CLIENT_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

interface ApiErrorShape {
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
    readonly details?: readonly { readonly field?: string; readonly message: string }[];
  };
}

export function EditProfileForm({ initialProfile }: EditProfileFormProps) {
  const { locale, messages, t, tCount } = useI18n();
  const router = useRouter();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [savedProfile, setSavedProfile] = React.useState<OwnProfileDto>(initialProfile);
  const [fullName, setFullName] = React.useState(initialProfile.fullName);
  const [handle, setHandle] = React.useState(initialProfile.handle);
  const [bio, setBio] = React.useState(initialProfile.bio);

  const [savingProfile, setSavingProfile] = React.useState(false);
  const [profileError, setProfileError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Partial<Record<string, string>>>({});
  const [profileSuccess, setProfileSuccess] = React.useState<string | null>(null);

  const [cropImageUrl, setCropImageUrl] = React.useState<string | null>(null);
  const [cropModalOpen, setCropModalOpen] = React.useState(false);
  const [uploadingAvatar, setUploadingAvatar] = React.useState(false);
  const [removingAvatar, setRemovingAvatar] = React.useState(false);
  const [avatarError, setAvatarError] = React.useState<string | null>(null);
  const [avatarSuccess, setAvatarSuccess] = React.useState<string | null>(null);

  const revokeCropUrl = React.useCallback((url: string | null) => {
    if (url) {
      URL.revokeObjectURL(url);
    }
  }, []);

  React.useEffect(() => {
    return () => {
      revokeCropUrl(cropImageUrl);
    };
  }, [cropImageUrl, revokeCropUrl]);

  const hasProfileChanges =
    fullName.trim() !== savedProfile.fullName ||
    handle.trim().replace(/^@/, '').toLowerCase() !== savedProfile.handle ||
    bio.replace(/\r\n?/g, '\n').trim() !== savedProfile.bio;

  function handleSelectAvatarFile(event: React.ChangeEvent<HTMLInputElement>) {
    setAvatarError(null);
    setAvatarSuccess(null);

    const file = event.target.files?.[0];
    // Reset input value so selecting the same file again still triggers onChange.
    event.target.value = '';

    if (!file) {
      return;
    }

    if (
      file.size > MAX_CLIENT_AVATAR_BYTES ||
      (file.type && !ALLOWED_CLIENT_TYPES.has(file.type))
    ) {
      setAvatarError(t('settings.editProfile.avatarInvalidClient'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setCropImageUrl((prev) => {
      revokeCropUrl(prev);
      return objectUrl;
    });
    setCropModalOpen(true);
  }

  function handleCloseCropModal() {
    if (uploadingAvatar) {
      return;
    }
    setCropModalOpen(false);
    setCropImageUrl((prev) => {
      revokeCropUrl(prev);
      return null;
    });
    setAvatarError(null);
  }

  async function handleConfirmCrop(croppedBlob: Blob) {
    setUploadingAvatar(true);
    setAvatarError(null);
    setAvatarSuccess(null);

    try {
      const formData = new FormData();
      formData.append('file', croppedBlob, 'avatar.jpg');

      const response = await authFetch('/api/v1/users/me/avatar', {
        method: 'POST',
        body: formData,
      });

      const payload = (await response.json().catch(() => null)) as
        { readonly avatarUrl?: string; readonly message?: string } | ApiErrorShape | null;

      if (!response.ok) {
        const apiError = (payload as ApiErrorShape | null)?.error;
        const message = translateApiError(
          {
            code: apiError?.code,
            message: apiError?.message,
            fallbackKey: 'settings.editProfile.avatarUpdateError',
          },
          messages,
        );
        setAvatarError(message);
        return;
      }

      const nextUrl =
        payload && 'avatarUrl' in payload && typeof payload.avatarUrl === 'string'
          ? payload.avatarUrl
          : null;

      setSavedProfile((prev) => ({ ...prev, avatarUrl: nextUrl }));
      setAvatarSuccess(t('settings.editProfile.avatarUpdatedSuccess'));
      setCropModalOpen(false);
      setCropImageUrl((prev) => {
        revokeCropUrl(prev);
        return null;
      });
      router.refresh();
    } catch {
      setAvatarError(t('settings.editProfile.networkError'));
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleRemoveAvatar() {
    if (removingAvatar || !savedProfile.avatarUrl) {
      return;
    }
    setRemovingAvatar(true);
    setAvatarError(null);
    setAvatarSuccess(null);

    try {
      const response = await authFetch('/api/v1/users/me/avatar', {
        method: 'DELETE',
      });
      const payload = (await response.json().catch(() => null)) as
        { readonly message?: string } | ApiErrorShape | null;

      if (!response.ok) {
        const apiError = (payload as ApiErrorShape | null)?.error;
        const message = translateApiError(
          {
            code: apiError?.code,
            message: apiError?.message,
            fallbackKey: 'settings.editProfile.avatarRemoveError',
          },
          messages,
        );
        setAvatarError(message);
        return;
      }

      setSavedProfile((prev) => ({ ...prev, avatarUrl: null }));
      setAvatarSuccess(t('settings.editProfile.avatarRemovedSuccess'));
      router.refresh();
    } catch {
      setAvatarError(t('settings.editProfile.networkError'));
    } finally {
      setRemovingAvatar(false);
    }
  }

  async function handleSaveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingProfile || !hasProfileChanges) {
      return;
    }

    setSavingProfile(true);
    setProfileError(null);
    setProfileSuccess(null);
    setFieldErrors({});

    const patchBody: Record<string, string> = {};
    if (fullName.trim() !== savedProfile.fullName) {
      patchBody.fullName = fullName;
    }
    const cleanedHandle = handle.trim().replace(/^@/, '').toLowerCase();
    if (cleanedHandle !== savedProfile.handle) {
      patchBody.handle = cleanedHandle;
    }
    if (bio.replace(/\r\n?/g, '\n').trim() !== savedProfile.bio) {
      patchBody.bio = bio;
    }

    try {
      const response = await authFetch('/api/v1/users/me/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(patchBody),
      });

      const payload = (await response.json().catch(() => null)) as
        { readonly profile?: OwnProfileDto; readonly message?: string } | ApiErrorShape | null;

      if (!response.ok) {
        const err = (payload as ApiErrorShape | null)?.error;
        setFieldErrors(translateFieldDetails(err?.details, messages));
        setProfileError(
          translateApiError(
            {
              code: err?.code,
              message: err?.message,
              fallbackKey: 'settings.editProfile.profileSaveError',
            },
            messages,
          ),
        );
        return;
      }

      if (payload && 'profile' in payload && payload.profile) {
        setSavedProfile(payload.profile);
        setFullName(payload.profile.fullName);
        setHandle(payload.profile.handle);
        setBio(payload.profile.bio);
      }
      setProfileSuccess(t('settings.editProfile.profileSavedSuccess'));
      router.refresh();
    } catch {
      setProfileError(t('settings.editProfile.networkError'));
    } finally {
      setSavingProfile(false);
    }
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <header className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <Link
            href={`/u/${encodeURIComponent(savedProfile.handle)}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>{t('settings.editProfile.viewProfile')}</span>
          </Link>
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            {t('settings.editProfile.profileCardTitle')}
          </h1>
        </div>
      </header>

      <Card className="gap-0 overflow-hidden rounded-2xl border-border/75 py-0 sm:rounded-3xl">
        <CardHeader className="border-b border-border/50 px-4 py-4 sm:px-6 sm:py-5">
          <div className="min-w-0 space-y-1">
            <CardTitle className="text-base sm:text-lg">
              {t('settings.editProfile.avatarCardTitle')}
            </CardTitle>
            <CardDescription className="text-xs leading-relaxed sm:text-sm">
              {t('settings.editProfile.avatarCardDescription')}
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 px-4 py-4 sm:px-6 sm:py-6">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-5">
            <UserAvatar
              fullName={savedProfile.fullName}
              avatarUrl={savedProfile.avatarUrl}
              size="xl"
            />

            <div className="w-full min-w-0 space-y-2.5 sm:w-auto">
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
                <input
                  ref={fileInputRef}
                  id="profile-avatar-file"
                  name="avatarFile"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  onChange={handleSelectAvatarFile}
                  className="sr-only"
                  aria-label={t('settings.editProfile.selectAvatarAria')}
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={uploadingAvatar || removingAvatar}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-10 w-full rounded-xl sm:h-9 sm:w-auto"
                >
                  <Camera className="size-4" aria-hidden="true" />
                  <span>{t('settings.editProfile.changeAvatar')}</span>
                </Button>

                {savedProfile.avatarUrl ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploadingAvatar || removingAvatar}
                    onClick={() => void handleRemoveAvatar()}
                    className="h-10 w-full rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive sm:h-9 sm:w-auto"
                  >
                    {removingAvatar ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 className="size-4" aria-hidden="true" />
                    )}
                    <span>{t('settings.editProfile.removeAvatar')}</span>
                  </Button>
                ) : null}
              </div>

              <p className="text-xs text-muted-foreground">
                {t('settings.editProfile.avatarFormatHint')}
              </p>
            </div>
          </div>

          {avatarError && !cropModalOpen ? (
            <Alert variant="destructive">
              <AlertDescription>{avatarError}</AlertDescription>
            </Alert>
          ) : null}

          {avatarSuccess ? (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-emerald-600/30 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/45 dark:text-emerald-200"
            >
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              <span>{avatarSuccess}</span>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card className="gap-0 overflow-hidden rounded-2xl border-border/75 py-0 sm:rounded-3xl">
        <CardHeader className="border-b border-border/50 px-4 py-4 sm:px-6 sm:py-5">
          <CardTitle className="text-base sm:text-lg">
            {t('settings.editProfile.profileCardTitle')}
          </CardTitle>
          <CardDescription className="text-xs leading-relaxed sm:text-sm">
            {t('settings.editProfile.profileCardDescription')}
          </CardDescription>
        </CardHeader>

        <CardContent className="px-4 py-4 sm:px-6 sm:py-6">
          <form
            onSubmit={(event) => void handleSaveProfile(event)}
            className="space-y-5"
            noValidate
          >
            {profileError ? (
              <Alert variant="destructive">
                <AlertDescription>{profileError}</AlertDescription>
              </Alert>
            ) : null}

            {profileSuccess ? (
              <div
                role="status"
                className="flex items-center gap-2 rounded-lg border border-emerald-600/30 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
              >
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                <span>{profileSuccess}</span>
              </div>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="profile-full-name">
                {t('settings.editProfile.displayNameLabel')}
              </Label>
              <Input
                id="profile-full-name"
                name="fullName"
                value={fullName}
                maxLength={50}
                autoComplete="name"
                disabled={savingProfile}
                onChange={(event) => {
                  setFullName(event.target.value);
                  setProfileSuccess(null);
                }}
                className="h-11 rounded-xl text-base sm:h-10 sm:text-sm"
              />
              {fieldErrors.fullName ? (
                <p className="text-xs font-medium text-destructive">{fieldErrors.fullName}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="profile-handle">{t('settings.editProfile.handleLabel')}</Label>
              <div className="relative flex items-center">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 text-sm font-medium text-muted-foreground"
                >
                  @
                </span>
                <Input
                  id="profile-handle"
                  name="handle"
                  value={handle}
                  maxLength={30}
                  autoComplete="username"
                  disabled={savingProfile}
                  onChange={(event) => {
                    setHandle(event.target.value.replace(/^@+/, ''));
                    setProfileSuccess(null);
                  }}
                  className="h-11 rounded-xl pl-7 text-base sm:h-10 sm:text-sm"
                />
              </div>
              {fieldErrors.handle ? (
                <p className="text-xs font-medium text-destructive">{fieldErrors.handle}</p>
              ) : null}
              <p className="text-xs text-muted-foreground">
                {savedProfile.handleChangesRemaining > 0
                  ? tCount(
                      'settings.editProfile.handleHintRemainingOne',
                      'settings.editProfile.handleHintRemainingOther',
                      savedProfile.handleChangesRemaining,
                    )
                  : savedProfile.nextHandleChangeAvailableAt
                    ? t('settings.editProfile.handleHintLimitWithDate', {
                        date: formatLocalizedDate(savedProfile.nextHandleChangeAvailableAt, locale),
                      })
                    : t('settings.editProfile.handleHintLimit')}
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="profile-bio">{t('settings.editProfile.bioLabel')}</Label>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {bio.length} / {BIO_MAX_LENGTH}
                </span>
              </div>
              <textarea
                id="profile-bio"
                name="bio"
                rows={4}
                maxLength={BIO_MAX_LENGTH}
                disabled={savingProfile}
                placeholder={t('settings.editProfile.bioPlaceholder')}
                value={bio}
                onChange={(event) => {
                  setBio(event.target.value);
                  setProfileSuccess(null);
                }}
                className="flex min-h-[104px] w-full resize-none rounded-xl border border-input bg-transparent px-3 py-2.5 text-base shadow-xs transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
              />
              {fieldErrors.bio ? (
                <p className="text-xs font-medium text-destructive">{fieldErrors.bio}</p>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                type="submit"
                disabled={savingProfile || !hasProfileChanges}
                className="h-11 w-full rounded-xl sm:h-10 sm:w-auto sm:min-w-[144px]"
              >
                {savingProfile ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    <span>{t('common.actions.saving')}</span>
                  </>
                ) : (
                  <span>{t('common.actions.saveChanges')}</span>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <AvatarCropModal
        open={cropModalOpen}
        imageSrc={cropImageUrl}
        saving={uploadingAvatar}
        errorMessage={avatarError}
        onClose={handleCloseCropModal}
        onConfirm={handleConfirmCrop}
      />
    </div>
  );
}
