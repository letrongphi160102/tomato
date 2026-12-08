import { pgEnum } from 'drizzle-orm/pg-core';

export const USER_STATUSES = [
  'pending_verification',
  'active',
  'locked',
  'suspended',
  'deleted',
] as const;

export type UserStatus = (typeof USER_STATUSES)[number];

export const userStatusEnum = pgEnum('user_status', USER_STATUSES);

export const USER_GENDERS = ['male', 'female', 'other'] as const;

export type UserGender = (typeof USER_GENDERS)[number];

export const userGenderEnum = pgEnum('user_gender', USER_GENDERS);

export const AUTH_PROVIDERS = ['email_password'] as const;

export type AuthProvider = (typeof AUTH_PROVIDERS)[number];

export const authProviderEnum = pgEnum('auth_provider', AUTH_PROVIDERS);

export const VERIFICATION_TOKEN_PURPOSES = [
  'email_verify',
  'password_reset',
  'password_change',
  'password_change_ticket',
] as const;

export type VerificationTokenPurpose = (typeof VERIFICATION_TOKEN_PURPOSES)[number];

export const verificationTokenPurposeEnum = pgEnum(
  'verification_token_purpose',
  VERIFICATION_TOKEN_PURPOSES,
);

export const FOLLOW_STATUSES = ['requested', 'following'] as const;

export type FollowStatus = (typeof FOLLOW_STATUSES)[number];

export const followStatusEnum = pgEnum('follow_status', FOLLOW_STATUSES);

export const NOTIFICATION_TYPES = [
  'follow_request',
  'follow_accepted',
  'new_follower',
  'message_request',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const notificationTypeEnum = pgEnum('notification_type', NOTIFICATION_TYPES);

export const CONVERSATION_TYPES = ['direct'] as const;

export type ConversationType = (typeof CONVERSATION_TYPES)[number];

export const conversationTypeEnum = pgEnum('conversation_type', CONVERSATION_TYPES);

export const CONVERSATION_INBOX_STATES = ['primary', 'pending', 'declined'] as const;

export type ConversationInboxState = (typeof CONVERSATION_INBOX_STATES)[number];

export const conversationInboxStateEnum = pgEnum(
  'conversation_inbox_state',
  CONVERSATION_INBOX_STATES,
);

export const MESSAGE_TYPES = ['text', 'image', 'voice', 'call_event'] as const;

export type MessageType = (typeof MESSAGE_TYPES)[number];

export const messageTypeEnum = pgEnum('message_type', MESSAGE_TYPES);

export const ATTACHMENT_MEDIA_KINDS = ['image', 'voice'] as const;

export type AttachmentMediaKind = (typeof ATTACHMENT_MEDIA_KINDS)[number];

export const attachmentMediaKindEnum = pgEnum('attachment_media_kind', ATTACHMENT_MEDIA_KINDS);

export const CALL_TYPES = ['audio', 'video'] as const;

export type CallType = (typeof CALL_TYPES)[number];

export const callTypeEnum = pgEnum('call_type', CALL_TYPES);

export const CALL_STATUSES = [
  'ringing',
  'connected',
  'ended',
  'missed',
  'declined',
  'busy',
] as const;

export type CallStatus = (typeof CALL_STATUSES)[number];

export const callStatusEnum = pgEnum('call_status', CALL_STATUSES);

export const SUDOKU_DIFFICULTY_VALUES = [
  'easy',
  'medium',
  'hard',
  'expert',
  'master',
  'extreme',
] as const;

export type SudokuDifficultyValue = (typeof SUDOKU_DIFFICULTY_VALUES)[number];

export const sudokuDifficultyEnum = pgEnum('sudoku_difficulty', SUDOKU_DIFFICULTY_VALUES);

export const SUDOKU_GAME_STATUSES = ['in_progress', 'completed', 'failed', 'abandoned'] as const;

export type SudokuGameStatus = (typeof SUDOKU_GAME_STATUSES)[number];

export const sudokuGameStatusEnum = pgEnum('sudoku_game_status', SUDOKU_GAME_STATUSES);

export const FLAPPY_ORBS_MAP_VALUES = [
  'city',
  'ocean',
  'beach',
  'forest',
  'mountain',
  'desert',
  'snowy_valley',
  'countryside',
  'meadow',
  'flower_field',
  'christmas',
] as const;

export type FlappyOrbsMapValue = (typeof FLAPPY_ORBS_MAP_VALUES)[number];

export const flappyOrbsMapEnum = pgEnum('flappy_orbs_map', FLAPPY_ORBS_MAP_VALUES);

export const FLAPPY_ORBS_SKIN_VALUES = [
  'rainbow_prism',
  'magma_core',
  'aqua_droplet',
  'cosmic_void',
  'neon_pulse',
  'frost_crystal',
  'solar_flare',
  'emerald_spirit',
  'sakura_pearl',
  'holiday_ornament',
] as const;

export type FlappyOrbsSkinValue = (typeof FLAPPY_ORBS_SKIN_VALUES)[number];

export const flappyOrbsSkinEnum = pgEnum('flappy_orbs_skin', FLAPPY_ORBS_SKIN_VALUES);

export const FLAPPY_ORBS_RUN_STATUSES = ['in_progress', 'completed', 'abandoned'] as const;

export type FlappyOrbsRunStatus = (typeof FLAPPY_ORBS_RUN_STATUSES)[number];

export const flappyOrbsRunStatusEnum = pgEnum('flappy_orbs_run_status', FLAPPY_ORBS_RUN_STATUSES);

export const DIARY_IMAGE_STATUSES = ['pending', 'committed'] as const;

export type DiaryImageStatus = (typeof DIARY_IMAGE_STATUSES)[number];

export const diaryImageStatusEnum = pgEnum('diary_image_status', DIARY_IMAGE_STATUSES);

export const CINEMA_ROOM_VISIBILITIES = ['mutual_friends', 'invite_only'] as const;

export type CinemaRoomVisibility = (typeof CINEMA_ROOM_VISIBILITIES)[number];

export const cinemaRoomVisibilityEnum = pgEnum('cinema_room_visibility', CINEMA_ROOM_VISIBILITIES);

export const CINEMA_ROOM_CONTROL_MODES = ['host_only', 'collaborative'] as const;

export type CinemaRoomControlMode = (typeof CINEMA_ROOM_CONTROL_MODES)[number];

export const cinemaRoomControlModeEnum = pgEnum(
  'cinema_room_control_mode',
  CINEMA_ROOM_CONTROL_MODES,
);

export const CINEMA_ROOM_STATUSES = ['active', 'ended'] as const;

export type CinemaRoomStatus = (typeof CINEMA_ROOM_STATUSES)[number];

export const cinemaRoomStatusEnum = pgEnum('cinema_room_status', CINEMA_ROOM_STATUSES);

export const CINEMA_PLAYBACK_STATES = ['idle', 'playing', 'paused'] as const;

export type CinemaPlaybackState = (typeof CINEMA_PLAYBACK_STATES)[number];

export const cinemaPlaybackStateEnum = pgEnum('cinema_playback_state', CINEMA_PLAYBACK_STATES);

export const CINEMA_VIDEO_SOURCES = ['youtube'] as const;

export type CinemaVideoSource = (typeof CINEMA_VIDEO_SOURCES)[number];

export const cinemaVideoSourceEnum = pgEnum('cinema_video_source', CINEMA_VIDEO_SOURCES);

export const CINEMA_DANMAKU_POSITIONS = ['scroll', 'top', 'bottom'] as const;

export type CinemaDanmakuPosition = (typeof CINEMA_DANMAKU_POSITIONS)[number];

export const cinemaDanmakuPositionEnum = pgEnum(
  'cinema_danmaku_position',
  CINEMA_DANMAKU_POSITIONS,
);
