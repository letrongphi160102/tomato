import type { ApiErrorCode, ApiErrorDetail } from '@/core/security/http-response';
import { isBrowserFileReadError } from '@/lib/e2ee/media-cipher';
import { E2eeCryptoError, type E2eeErrorCode } from '@/lib/e2ee/types';
import { viMessages } from '@/lib/i18n/messages/vi';
import { getMessageByKey, interpolateTemplate } from '@/lib/i18n/translate';
import type { I18nKey, I18nMessages } from '@/lib/i18n/types';

/**
 * Exhaustive client-safe mapping for all 38 server `ApiErrorCode` values.
 * Never imports `enMessages` or `server-only` modules so the English bundle remains strictly lazy-loaded.
 */
export const API_ERROR_CODE_KEYS: Readonly<Record<ApiErrorCode, I18nKey>> = Object.freeze({
  VALIDATION_ERROR: 'errors.api.VALIDATION_ERROR',
  INVALID_CREDENTIALS: 'errors.api.INVALID_CREDENTIALS',
  EMAIL_NOT_VERIFIED: 'errors.api.EMAIL_NOT_VERIFIED',
  ACCOUNT_LOCKED: 'errors.api.ACCOUNT_LOCKED',
  ACCOUNT_SUSPENDED: 'errors.api.ACCOUNT_SUSPENDED',
  UNAUTHORIZED: 'errors.api.UNAUTHORIZED',
  FORBIDDEN: 'errors.api.FORBIDDEN',
  CSRF_VALIDATION_FAILED: 'errors.api.CSRF_VALIDATION_FAILED',
  NOT_FOUND: 'errors.api.NOT_FOUND',
  CONFLICT: 'errors.api.CONFLICT',
  RATE_LIMITED: 'errors.api.RATE_LIMITED',
  CAPTCHA_REQUIRED: 'errors.api.CAPTCHA_REQUIRED',
  CAPTCHA_INVALID: 'errors.api.CAPTCHA_INVALID',
  TOKEN_INVALID: 'errors.api.TOKEN_INVALID',
  TOKEN_EXPIRED: 'errors.api.TOKEN_EXPIRED',
  CHAT_PENDING_TEXT_ONLY: 'errors.api.CHAT_PENDING_TEXT_ONLY',
  CHAT_PENDING_LIMIT_REACHED: 'errors.api.CHAT_PENDING_LIMIT_REACHED',
  CHAT_SELF_CONVERSATION_FORBIDDEN: 'errors.api.CHAT_SELF_CONVERSATION_FORBIDDEN',
  CHAT_MESSAGE_EDIT_WINDOW_EXPIRED: 'errors.api.CHAT_MESSAGE_EDIT_WINDOW_EXPIRED',
  CHAT_MESSAGE_RECALL_WINDOW_EXPIRED: 'errors.api.CHAT_MESSAGE_RECALL_WINDOW_EXPIRED',
  CHAT_MESSAGE_EDIT_LIMIT_REACHED: 'errors.api.CHAT_MESSAGE_EDIT_LIMIT_REACHED',
  CHAT_MESSAGE_ALREADY_RECALLED: 'errors.api.CHAT_MESSAGE_ALREADY_RECALLED',
  CHAT_MESSAGE_EDIT_UNSUPPORTED_TYPE: 'errors.api.CHAT_MESSAGE_EDIT_UNSUPPORTED_TYPE',
  CHAT_MESSAGE_RECALL_UNSUPPORTED_TYPE: 'errors.api.CHAT_MESSAGE_RECALL_UNSUPPORTED_TYPE',
  CHAT_MESSAGE_ACTION_UNSUPPORTED_TYPE: 'errors.api.CHAT_MESSAGE_ACTION_UNSUPPORTED_TYPE',
  CHAT_FORWARD_TARGET_NOT_ELIGIBLE: 'errors.api.CHAT_FORWARD_TARGET_NOT_ELIGIBLE',
  CHAT_PINNED_MESSAGES_LIMIT_REACHED: 'errors.api.CHAT_PINNED_MESSAGES_LIMIT_REACHED',
  CHAT_PINNED_CONVERSATIONS_LIMIT_REACHED: 'errors.api.CHAT_PINNED_CONVERSATIONS_LIMIT_REACHED',
  CALL_BUSY: 'errors.api.CALL_BUSY',
  CALL_ALREADY_ENDED: 'errors.api.CALL_ALREADY_ENDED',
  CALL_INVALID_STATE: 'errors.api.CALL_INVALID_STATE',
  DIARY_ENTRY_LOCKED: 'errors.api.DIARY_ENTRY_LOCKED',
  DIARY_VERSION_CONFLICT: 'errors.api.DIARY_VERSION_CONFLICT',
  DIARY_ALREADY_EXISTS_TODAY: 'errors.api.DIARY_ALREADY_EXISTS_TODAY',
  DIARY_IMAGE_LIMIT_REACHED: 'errors.api.DIARY_IMAGE_LIMIT_REACHED',
  DIARY_TIMEZONE_COOLDOWN: 'errors.api.DIARY_TIMEZONE_COOLDOWN',
  CINEMA_ACTIVE_ROOM_EXISTS: 'errors.api.CINEMA_ACTIVE_ROOM_EXISTS',
  CINEMA_ROOM_FULL: 'errors.api.CINEMA_ROOM_FULL',
  CINEMA_QUEUE_LIMIT_REACHED: 'errors.api.CINEMA_QUEUE_LIMIT_REACHED',
  CINEMA_ROOM_ENDED: 'errors.api.CINEMA_ROOM_ENDED',
  CINEMA_HOST_CONTROL_ONLY: 'errors.api.CINEMA_HOST_CONTROL_ONLY',
  PAYLOAD_TOO_LARGE: 'errors.api.PAYLOAD_TOO_LARGE',
  INTERNAL_ERROR: 'errors.api.INTERNAL_ERROR',
});

export const E2EE_ERROR_CODE_KEYS: Readonly<Record<E2eeErrorCode, I18nKey>> = Object.freeze({
  WEBCRYPTO_UNAVAILABLE: 'errors.e2ee.WEBCRYPTO_UNAVAILABLE',
  INVALID_KEY_FORMAT: 'errors.e2ee.INVALID_KEY_FORMAT',
  INVALID_PIN_FORMAT: 'errors.e2ee.INVALID_PIN_FORMAT',
  NO_RECIPIENT_KEYS: 'errors.e2ee.NO_RECIPIENT_KEYS',
  MISSING_WRAPPED_KEY: 'errors.e2ee.MISSING_WRAPPED_KEY',
  INVALID_SIGNATURE: 'errors.e2ee.INVALID_SIGNATURE',
  UNTRUSTED_SIGNING_KEY: 'errors.e2ee.UNTRUSTED_SIGNING_KEY',
  AAD_OR_CIPHERTEXT_TAMPERED: 'errors.e2ee.AAD_OR_CIPHERTEXT_TAMPERED',
  BACKUP_DECRYPT_FAILED: 'errors.e2ee.BACKUP_DECRYPT_FAILED',
  MEDIA_INVALID_TYPE: 'errors.e2ee.MEDIA_INVALID_TYPE',
  MEDIA_TOO_LARGE: 'errors.e2ee.MEDIA_TOO_LARGE',
  MEDIA_READ_FAILED: 'errors.e2ee.MEDIA_READ_FAILED',
  MEDIA_INTEGRITY_MISMATCH: 'errors.e2ee.MEDIA_INTEGRITY_MISMATCH',
  MEDIA_DECRYPT_FAILED: 'errors.e2ee.MEDIA_DECRYPT_FAILED',
});

/**
 * Exact reverse-lookup from canonical Vietnamese server/schema strings to i18n keys.
 * Kept as pure literals so client code never pulls in server-only message modules.
 */
const STATIC_MESSAGE_TO_KEY: ReadonlyMap<string, I18nKey> = new Map<string, I18nKey>([
  // Auth
  [
    'Đăng ký thành công! Mã xác minh gồm 6 chữ số đã được gửi tới hộp thư của bạn.',
    'auth.register.successMessage',
  ],
  [
    'Nếu tài khoản đang chờ xác minh, mã xác minh mới đã được gửi tới hộp thư của bạn.',
    'auth.verifyEmail.resendSuccess',
  ],
  [
    'Địa chỉ email này đã được đăng ký tài khoản TOMATO. Vui lòng đăng nhập.',
    'errors.validation.emailAlreadyExists',
  ],
  [
    'ID tài khoản này đã được sử dụng. Vui lòng chọn ID khác.',
    'errors.validation.usernameAlreadyExists',
  ],
  ['Email hoặc mật khẩu không chính xác.', 'errors.api.INVALID_CREDENTIALS'],
  [
    'Tài khoản của bạn chưa được xác minh email. Vui lòng nhập mã OTP hoặc yêu cầu gửi lại mã mới.',
    'errors.api.EMAIL_NOT_VERIFIED',
  ],
  [
    'Tài khoản của bạn đang bị tạm khóa để bảo vệ an toàn. Vui lòng sử dụng tính năng Quên mật khẩu để mở khóa qua email.',
    'errors.api.ACCOUNT_LOCKED',
  ],
  [
    'Tài khoản của bạn đã bị tạm đình chỉ do vi phạm chính sách sử dụng của TOMATO.',
    'errors.api.ACCOUNT_SUSPENDED',
  ],
  [
    'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
    'errors.api.UNAUTHORIZED',
  ],
  ['Bạn không có quyền thực hiện thao tác này.', 'errors.api.FORBIDDEN'],
  ['Không tìm thấy phiên đăng nhập được yêu cầu.', 'errors.validation.sessionNotFound'],
  [
    'Không tìm thấy tài khoản TOMATO nào gắn với địa chỉ email này.',
    'errors.validation.forgotPasswordEmailNotFound',
  ],
  [
    'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã được sử dụng.',
    'errors.validation.resetTokenInvalidOrExpired',
  ],
  [
    'Liên kết đặt lại mật khẩu đã hết hạn. Vui lòng yêu cầu liên kết mới.',
    'errors.validation.resetTokenExpired',
  ],
  [
    'Vui lòng hoàn tất bước xác nhận qua email trước khi đặt mật khẩu mới.',
    'errors.validation.changePasswordTicketRequired',
  ],
  [
    'Phiên xác nhận đổi mật khẩu không hợp lệ hoặc đã được sử dụng. Vui lòng xác nhận lại qua email.',
    'errors.validation.changePasswordTicketInvalid',
  ],
  [
    'Phiên xác nhận đổi mật khẩu đã hết hạn. Vui lòng yêu cầu mã xác nhận mới qua email.',
    'errors.validation.changePasswordTicketExpired',
  ],
  [
    'Bạn đã nhập sai mật khẩu hiện tại quá số lần cho phép. Vui lòng xác nhận lại qua email.',
    'errors.validation.changePasswordTicketRevokedMaxAttempts',
  ],
  ['Vui lòng nhập mật khẩu hiện tại.', 'errors.validation.currentPasswordRequired'],
  ['Mật khẩu hiện tại không chính xác.', 'errors.validation.currentPasswordIncorrect'],
  [
    'Mật khẩu mới không được trùng với mật khẩu hiện tại.',
    'errors.validation.newPasswordSameAsCurrent',
  ],
  [
    'Mật khẩu tài khoản vừa được thay đổi. Vui lòng thử lại.',
    'errors.validation.passwordChangeConcurrentConflict',
  ],
  ['Dữ liệu gửi lên không phải định dạng JSON hợp lệ.', 'errors.validation.invalidJsonBody'],
  ['Kích thước yêu cầu vượt quá giới hạn cho phép.', 'errors.api.PAYLOAD_TOO_LARGE'],
  [
    'Thông tin nhập vào chưa hợp lệ. Vui lòng kiểm tra lại các trường bên dưới.',
    'errors.api.VALIDATION_ERROR',
  ],
  ['Thông tin nhập vào chưa hợp lệ. Vui lòng kiểm tra lại.', 'errors.api.VALIDATION_ERROR'],
  ['Thông tin yêu cầu chưa hợp lệ. Vui lòng kiểm tra lại.', 'errors.api.VALIDATION_ERROR'],
  ['Dữ liệu gửi lên không hợp lệ.', 'errors.api.VALIDATION_ERROR'],
  ['Dữ liệu cuộc gọi không hợp lệ.', 'errors.api.VALIDATION_ERROR'],
  ['Dữ liệu ván chơi không hợp lệ.', 'errors.api.VALIDATION_ERROR'],
  ['Vui lòng nhập địa chỉ email.', 'errors.validation.emailRequired'],
  ['Địa chỉ email không đúng định dạng.', 'errors.validation.emailInvalid'],
  ['Địa chỉ email không được vượt quá 254 ký tự.', 'errors.validation.emailTooLong'],
  ['Vui lòng nhập họ tên.', 'errors.validation.fullNameRequired'],
  ['Họ tên phải có ít nhất 2 ký tự.', 'errors.validation.fullNameTooShort'],
  ['Họ tên không được vượt quá 50 ký tự.', 'errors.validation.fullNameTooLong'],
  ['Họ tên chứa ký tự điều khiển không hợp lệ.', 'errors.validation.fullNameInvalidChars'],
  ['Vui lòng nhập tên hiển thị.', 'errors.validation.displayNameRequired'],
  ['Tên hiển thị phải có ít nhất 2 ký tự.', 'errors.validation.displayNameTooShort'],
  ['Tên hiển thị không được vượt quá 50 ký tự.', 'errors.validation.displayNameTooLong'],
  ['Tên hiển thị chứa ký tự không hợp lệ.', 'errors.validation.displayNameInvalidChars'],
  ['Vui lòng nhập ID tài khoản.', 'errors.validation.usernameRequired'],
  ['ID tài khoản không được chứa khoảng trắng.', 'errors.validation.usernameNoSpaces'],
  ['ID tài khoản phải có ít nhất 3 ký tự.', 'errors.validation.usernameTooShort'],
  ['ID tài khoản không được vượt quá 30 ký tự.', 'errors.validation.usernameTooLong'],
  [
    'ID tài khoản chỉ được chứa chữ cái không dấu, chữ số, dấu chấm (.) và gạch dưới (_).',
    'errors.validation.usernameInvalidChars',
  ],
  [
    'ID tài khoản chỉ được chứa chữ cái thường không dấu, chữ số, dấu chấm (.) và gạch dưới (_).',
    'errors.validation.handleInvalidChars',
  ],
  [
    'ID tài khoản không được bắt đầu, kết thúc bằng dấu chấm hoặc chứa hai dấu chấm liên tiếp.',
    'errors.validation.usernameInvalidDots',
  ],
  [
    'ID tài khoản này được hệ thống bảo lưu. Vui lòng chọn ID khác.',
    'errors.validation.usernameReserved',
  ],
  [
    'ID tài khoản này không thể sử dụng. Vui lòng chọn ID khác.',
    'errors.validation.usernameReserved',
  ],
  [
    'ID tài khoản này hiện không khả dụng. Vui lòng chọn ID khác.',
    'errors.validation.handleUnavailable',
  ],
  [
    'Bạn đã đổi ID tài khoản 2 lần trong 14 ngày qua. Vui lòng thử lại sau.',
    'errors.validation.handleChangeLimitReached',
  ],
  ['Vui lòng thay đổi ít nhất một thông tin để lưu.', 'errors.validation.updateEmptyPayload'],
  ['Vui lòng chọn giới tính.', 'errors.validation.genderRequired'],
  ['Vui lòng nhập mật khẩu.', 'errors.validation.passwordRequired'],
  ['Mật khẩu phải có ít nhất 12 ký tự.', 'errors.validation.passwordTooShort'],
  ['Mật khẩu không được vượt quá 128 ký tự.', 'errors.validation.passwordTooLong'],
  ['Mật khẩu không được chứa dấu tiếng Việt.', 'errors.validation.passwordNoVietnameseDiacritics'],
  [
    'Mật khẩu không được trùng hoặc chứa địa chỉ email của bạn.',
    'errors.validation.passwordMatchesEmail',
  ],
  ['Mật khẩu không được trùng với họ tên của bạn.', 'errors.validation.passwordMatchesFullName'],
  [
    'Mật khẩu không được trùng với ID tài khoản của bạn.',
    'errors.validation.passwordMatchesUsername',
  ],
  [
    'Mật khẩu này quá phổ biến hoặc dễ đoán. Vui lòng chọn cụm mật khẩu an toàn hơn.',
    'errors.validation.passwordTooCommon',
  ],
  ['Vui lòng chọn ngày sinh.', 'errors.validation.dateOfBirthRequired'],
  ['Ngày sinh không hợp lệ (định dạng YYYY-MM-DD).', 'errors.validation.dateOfBirthInvalid'],
  [
    'Bạn phải đủ từ 13 tuổi trở lên để đăng ký tài khoản TOMATO.',
    'errors.validation.dateOfBirthUnderage',
  ],
  ['Ngày sinh nằm ngoài phạm vi hợp lệ.', 'errors.validation.dateOfBirthOutOfRange'],
  [
    'Bạn cần đồng ý với Điều khoản sử dụng và Chính sách quyền riêng tư để tiếp tục.',
    'errors.validation.termsRequired',
  ],
  ['Vui lòng hoàn thành bước xác nhận bảo mật.', 'errors.api.CAPTCHA_REQUIRED'],
  [
    'Bước xác nhận bảo mật không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.',
    'errors.api.CAPTCHA_INVALID',
  ],
  ['Mã xác minh phải gồm đúng 6 chữ số.', 'errors.validation.otpFormatInvalid'],
  ['Mã xác minh không hợp lệ hoặc đã hết hạn.', 'errors.validation.otpInvalidOrExpired'],
  ['Mã xác minh đã hết hạn. Vui lòng yêu cầu gửi lại mã mới.', 'errors.validation.otpExpired'],
  [
    'Bạn đã nhập sai mã xác minh 5 lần. Mã hiện tại đã bị hủy, vui lòng yêu cầu gửi mã mới.',
    'errors.validation.otpRevokedMaxAttempts',
  ],
  [
    'Hệ thống gửi email đang tạm gián đoạn. Vui lòng thử lại sau ít phút.',
    'errors.validation.emailDeliveryUnavailable',
  ],
  ['Đã có lỗi hệ thống xảy ra. Vui lòng thử lại sau.', 'errors.api.INTERNAL_ERROR'],

  // Profile, Social & Notifications
  ['Không tìm thấy người dùng được yêu cầu.', 'errors.validation.profileNotFound'],
  ['Ảnh không hợp lệ hoặc vượt quá kích thước cho phép.', 'errors.validation.invalidAvatar'],
  ['Vui lòng chọn một tệp ảnh để tải lên.', 'errors.validation.avatarFileRequired'],
  [
    'Bạn đã thay đổi ảnh đại diện quá nhiều lần. Vui lòng thử lại sau ít phút.',
    'errors.validation.avatarRateLimited',
  ],
  ['Tiểu sử không được vượt quá 160 ký tự.', 'errors.validation.bioTooLong'],
  ['Tiểu sử chỉ hỗ trợ tối đa 4 dòng.', 'errors.validation.bioTooManyLines'],
  ['Tiểu sử chứa ký tự không hợp lệ.', 'errors.validation.bioInvalidChars'],
  ['Vui lòng nhập ít nhất 2 ký tự để tìm kiếm.', 'errors.validation.searchQueryTooShort'],
  ['Từ khóa tìm kiếm quá dài.', 'errors.validation.searchQueryTooLong'],
  ['Bạn không thể tự theo dõi chính mình.', 'errors.validation.cannotFollowSelf'],
  ['Bạn không thể chặn chính mình.', 'errors.validation.cannotBlockSelf'],
  [
    'Thao tác này không thể thực hiện trên chính tài khoản của bạn.',
    'errors.validation.invalidSelfAction',
  ],
  ['Không tìm thấy thông báo được yêu cầu.', 'errors.validation.notificationNotFound'],

  // Chat & M13
  ['Không tìm thấy nội dung yêu cầu.', 'errors.api.NOT_FOUND'],
  ['Không tìm thấy tài nguyên được yêu cầu.', 'errors.api.NOT_FOUND'],
  [
    'Bạn không thể tự tạo cuộc trò chuyện với chính mình.',
    'errors.api.CHAT_SELF_CONVERSATION_FORBIDDEN',
  ],
  [
    'Khi cuộc trò chuyện đang chờ chấp nhận, bạn chỉ có thể gửi tin nhắn văn bản.',
    'errors.api.CHAT_PENDING_TEXT_ONLY',
  ],
  [
    'Bạn chỉ có thể gửi tối đa 3 tin nhắn trước khi người nhận chấp nhận cuộc trò chuyện.',
    'errors.api.CHAT_PENDING_LIMIT_REACHED',
  ],
  [
    'Bạn chỉ có thể chỉnh sửa tin nhắn do chính mình gửi.',
    'errors.validation.editForbiddenNotOwner',
  ],
  [
    'Bạn chỉ có thể thu hồi tin nhắn do chính mình gửi.',
    'errors.validation.recallForbiddenNotOwner',
  ],
  ['Đã quá thời hạn 5 phút để chỉnh sửa tin nhắn.', 'errors.api.CHAT_MESSAGE_EDIT_WINDOW_EXPIRED'],
  ['Đã quá thời hạn 5 phút để thu hồi tin nhắn.', 'errors.api.CHAT_MESSAGE_RECALL_WINDOW_EXPIRED'],
  [
    'Bạn đã đạt giới hạn tối đa 5 lần chỉnh sửa cho tin nhắn này.',
    'errors.api.CHAT_MESSAGE_EDIT_LIMIT_REACHED',
  ],
  ['Tin nhắn này đã được thu hồi.', 'errors.api.CHAT_MESSAGE_ALREADY_RECALLED'],
  ['Chỉ có thể chỉnh sửa tin nhắn văn bản.', 'errors.api.CHAT_MESSAGE_EDIT_UNSUPPORTED_TYPE'],
  ['Không thể thu hồi thẻ sự kiện cuộc gọi.', 'errors.api.CHAT_MESSAGE_RECALL_UNSUPPORTED_TYPE'],
  ['Dữ liệu cập nhật không hợp lệ. Vui lòng thử lại.', 'errors.validation.editDataInvalid'],
  [
    'Không thể thay thế khóa đồng bộ trực tiếp. Vui lòng sử dụng tính năng Quên mã PIN để đặt lại.',
    'errors.validation.backupKeyChangeRequiresReset',
  ],
  ['Tài khoản chưa thiết lập mã PIN tin nhắn.', 'errors.validation.backupNotFoundForReset'],
  [
    'Không tìm thấy địa chỉ email đã xác minh cho tài khoản này.',
    'errors.validation.pinResetEmailUnavailable',
  ],
  [
    'Mã xác nhận không đúng hoặc đã hết hạn. Vui lòng thử lại.',
    'errors.validation.pinResetOtpInvalidOrExpired',
  ],
  [
    'Bạn đã nhập sai mã xác nhận quá 5 lần. Mã đã bị hủy, vui lòng gửi mã mới.',
    'errors.validation.pinResetOtpRevokedMaxAttempts',
  ],
  ['Ảnh đính kèm vượt quá giới hạn tối đa 10 MB.', 'errors.validation.attachmentTooLargeImage'],
  ['Tin nhắn thoại vượt quá giới hạn tối đa 5 MB.', 'errors.validation.attachmentTooLargeVoice'],
  [
    'Tệp đính kèm chưa được tải lên hoàn tất. Vui lòng thử lại.',
    'errors.validation.attachmentUploadNotReady',
  ],
  [
    'Tệp đính kèm này đã được sử dụng cho một tin nhắn khác.',
    'errors.validation.attachmentAlreadyBound',
  ],
  ['Loại tệp đính kèm không khớp với loại tin nhắn.', 'errors.validation.attachmentTypeMismatch'],
  [
    'Tệp tải lên không khớp kích thước hoặc dữ liệu đã khai báo.',
    'errors.validation.attachmentIntegrityMismatch',
  ],
  ['Định dạng truyền tải tệp không hợp lệ.', 'errors.validation.attachmentInvalidContentType'],
  [
    'Bạn cần chấp nhận cuộc trò chuyện trước khi thả cảm xúc hoặc ghim tin nhắn.',
    'errors.validation.pendingInteractionForbidden',
  ],
  [
    'Chỉ có thể ghim cuộc trò chuyện trong hộp thư chính.',
    'errors.validation.pendingPinConversationForbidden',
  ],
  [
    'Chỉ có thể chuyển tiếp cho người cùng theo dõi nhau hoặc người đã từng trò chuyện.',
    'errors.api.CHAT_FORWARD_TARGET_NOT_ELIGIBLE',
  ],
  ['Không thể thả cảm xúc cho tin nhắn này.', 'errors.validation.reactionUnsupportedType'],
  ['Không thể ghim tin nhắn này.', 'errors.validation.pinUnsupportedType'],
  ['Không thể trả lời tin nhắn này.', 'errors.validation.replyUnsupportedType'],
  [
    'Đã đạt giới hạn tối đa 5 tin nhắn được ghim. Vui lòng gỡ ghim một tin nhắn trước khi ghim thêm.',
    'errors.api.CHAT_PINNED_MESSAGES_LIMIT_REACHED',
  ],
  [
    'Cuộc trò chuyện đã đạt tối đa 5 tin nhắn được ghim (bao gồm tin nhắn cũ không còn hiển thị ở phía bạn). Bạn có thể gỡ ghim tin cũ để ghim tin mới.',
    'errors.validation.pinnedMessagesLimitReachedWithHidden',
  ],
  [
    'Bạn chỉ có thể ghim tối đa 3 đoạn chat. Hãy bỏ ghim một đoạn chat khác trước khi ghim thêm.',
    'errors.api.CHAT_PINNED_CONVERSATIONS_LIMIT_REACHED',
  ],

  // Calls
  ['Không tìm thấy cuộc gọi yêu cầu.', 'errors.validation.callNotFound'],
  [
    'Bạn chỉ có thể gọi thoại hoặc gọi video sau khi cuộc trò chuyện được chấp nhận.',
    'errors.validation.callPendingForbidden',
  ],
  ['Bạn đang ở trong một cuộc gọi khác.', 'errors.validation.callerBusy'],
  ['Người dùng đang bận trong một cuộc gọi khác.', 'errors.validation.calleeBusy'],
  ['Cuộc gọi này đã kết thúc.', 'errors.api.CALL_ALREADY_ENDED'],
  [
    'Bạn không thể thực hiện thao tác này cho cuộc gọi hiện tại.',
    'errors.validation.callInvalidActionForRole',
  ],
  [
    'Không thể thực hiện thao tác ở trạng thái hiện tại của cuộc gọi.',
    'errors.api.CALL_INVALID_STATE',
  ],
  ['Cuộc gọi vẫn đang đổ chuông.', 'errors.validation.callTimeoutTooEarly'],

  // Sudoku
  ['Không tìm thấy ván chơi yêu cầu.', 'errors.validation.sudokuNotFound'],
  ['Ván chơi này đã kết thúc trước đó.', 'errors.validation.sudokuAlreadyFinished'],
  [
    'Ván chơi đã vượt quá số lỗi cho phép (tối đa 3 lỗi).',
    'errors.validation.sudokuTooManyMistakes',
  ],
  ['Bảng đáp án chưa chính xác hoặc chưa điền đầy đủ.', 'errors.validation.sudokuInvalidBoard'],
  ['Thời gian hoàn thành không hợp lệ.', 'errors.validation.sudokuInvalidTime'],

  // Flappy Orbs
  ['Không tìm thấy lượt chơi yêu cầu.', 'errors.validation.flappyOrbsNotFound'],
  ['Dữ liệu lượt chơi không hợp lệ.', 'errors.api.VALIDATION_ERROR'],
  ['Lượt chơi này đã kết thúc trước đó.', 'errors.validation.flappyOrbsAlreadyFinished'],
  [
    'Lượt chơi này đã quá thời hạn. Hệ thống sẽ tạo lượt mới cho lần bay tiếp theo.',
    'errors.validation.flappyOrbsExpired',
  ],
  [
    'Kết quả lượt chơi không thể xác thực. Vui lòng thử chơi lượt mới.',
    'errors.validation.flappyOrbsInvalidRun',
  ],
  ['Thời gian lượt chơi không hợp lệ.', 'errors.validation.flappyOrbsInvalidDuration'],

  // Diary
  [
    'Ảnh đính kèm chưa được tải lên hoàn tất. Vui lòng thử lại.',
    'errors.validation.diaryImageUploadNotReady',
  ],
  [
    'Ảnh tải lên không khớp kích thước hoặc dữ liệu đã khai báo.',
    'errors.validation.diaryImageIntegrityMismatch',
  ],
  ['Định dạng truyền tải ảnh không hợp lệ.', 'errors.validation.diaryImageInvalidContentType'],
  [
    'Bạn đang có quá nhiều ảnh chờ lưu. Vui lòng lưu hoặc thử lại sau ít phút.',
    'errors.validation.diaryImageQuotaReached',
  ],
  ['Mã ảnh tải lên đã tồn tại. Vui lòng thử lại.', 'errors.validation.diaryImagePublicIdConflict'],
  [
    'Mã trang nhật ký đã tồn tại. Vui lòng thử lại.',
    'errors.validation.diaryEntryPublicIdConflict',
  ],
  [
    'Múi giờ không hợp lệ. Vui lòng chọn một múi giờ hợp lệ.',
    'errors.validation.diaryTimezoneInvalid',
  ],
  ['Thiếu phiên bản trang nhật ký để cập nhật an toàn.', 'errors.validation.diaryVersionRequired'],

  // Specific client crypto/media error messages
  ['Mã PIN mới phải khác mã PIN hiện tại.', 'errors.e2ee.PIN_SAME_AS_CURRENT'],
  ['Mã PIN hiện tại không đúng.', 'errors.e2ee.CURRENT_PIN_INCORRECT'],
  ['Tin nhắn thoại quá ngắn.', 'errors.e2ee.MEDIA_VOICE_TOO_SHORT'],
  ['Tin nhắn thoại có thời lượng tối đa 2 phút.', 'errors.e2ee.MEDIA_VOICE_TOO_LONG'],
  ['Chỉ hỗ trợ ảnh định dạng PNG, JPG hoặc WebP.', 'messages.composer.imageTypeNotice'],
  ['Không thể đọc dữ liệu ảnh.', 'errors.e2ee.MEDIA_INVALID_TYPE'],
  ['Không thể đọc tệp ảnh từ thiết bị. Vui lòng chọn lại ảnh.', 'errors.e2ee.MEDIA_READ_FAILED'],
  ['Ảnh vượt quá kích thước tối đa 10 MB.', 'errors.validation.attachmentTooLargeImage'],
  ['Ảnh sau khi nén vẫn vượt quá 10 MB.', 'errors.validation.attachmentTooLargeImage'],
]);

function isKnownApiErrorCode(code: unknown): code is ApiErrorCode {
  return (
    typeof code === 'string' && Object.prototype.hasOwnProperty.call(API_ERROR_CODE_KEYS, code)
  );
}

function matchParameterizedServerMessage(
  rawMessage: string,
  messages: I18nMessages,
): string | null {
  const rateLimitMatch = /^Bạn thao tác quá nhanh\. Vui lòng thử lại sau (\d+) giây\.$/.exec(
    rawMessage,
  );
  if (rateLimitMatch) {
    const seconds = Number.parseInt(rateLimitMatch[1] ?? '', 10);
    if (Number.isFinite(seconds) && seconds > 0) {
      const key: I18nKey =
        seconds === 1
          ? 'errors.patterns.rateLimitedSecondsOne'
          : 'errors.patterns.rateLimitedSecondsOther';
      return interpolateTemplate(getMessageByKey(messages, key), { seconds });
    }
  }

  const resendMatch = /^Vui lòng chờ (\d+) giây trước khi yêu cầu gửi lại mã mới\.$/.exec(
    rawMessage,
  );
  if (resendMatch) {
    const seconds = Number.parseInt(resendMatch[1] ?? '', 10);
    if (Number.isFinite(seconds) && seconds > 0) {
      const key: I18nKey =
        seconds === 1
          ? 'errors.patterns.resendCooldownSecondsOne'
          : 'errors.patterns.resendCooldownSecondsOther';
      return interpolateTemplate(getMessageByKey(messages, key), { seconds });
    }
  }

  const changePwdCooldownMatch =
    /^Vui lòng chờ (\d+) giây trước khi yêu cầu gửi lại mã xác nhận\.$/.exec(rawMessage);
  if (changePwdCooldownMatch) {
    const seconds = Number.parseInt(changePwdCooldownMatch[1] ?? '', 10);
    if (Number.isFinite(seconds) && seconds > 0) {
      const key: I18nKey =
        seconds === 1
          ? 'errors.patterns.changePasswordCooldownOne'
          : 'errors.patterns.changePasswordCooldownOther';
      return interpolateTemplate(getMessageByKey(messages, key), { seconds });
    }
  }

  const otpRemMatch =
    /^Mã xác minh không chính xác\. Bạn còn (\d+) lần thử trước khi mã bị hủy\.$/.exec(rawMessage);
  if (otpRemMatch) {
    const count = Number.parseInt(otpRemMatch[1] ?? '', 10);
    if (Number.isFinite(count) && count > 0) {
      const key: I18nKey =
        count === 1 ? 'errors.patterns.otpRemainingOne' : 'errors.patterns.otpRemainingOther';
      return interpolateTemplate(getMessageByKey(messages, key), { count });
    }
  }

  const pinOtpRemMatch = /^Mã xác nhận không đúng\. Bạn còn (\d+) lần thử\.$/.exec(rawMessage);
  if (pinOtpRemMatch) {
    const count = Number.parseInt(pinOtpRemMatch[1] ?? '', 10);
    if (Number.isFinite(count) && count > 0) {
      const key: I18nKey =
        count === 1 ? 'errors.patterns.pinOtpRemainingOne' : 'errors.patterns.pinOtpRemainingOther';
      return interpolateTemplate(getMessageByKey(messages, key), { count });
    }
  }

  const dailyQuotaMatch =
    /^Bạn đã đạt giới hạn bắt đầu trò chuyện với 5 người mới trong ngày\. Vui lòng thử lại sau (\d+) phút\.$/.exec(
      rawMessage,
    );
  if (dailyQuotaMatch) {
    const minutes = Number.parseInt(dailyQuotaMatch[1] ?? '', 10);
    if (Number.isFinite(minutes) && minutes > 0) {
      const key: I18nKey =
        minutes === 1
          ? 'errors.patterns.chatDailyPendingQuotaOne'
          : 'errors.patterns.chatDailyPendingQuotaOther';
      return interpolateTemplate(getMessageByKey(messages, key), { minutes });
    }
  }

  const callRateMatch =
    /^Bạn thực hiện cuộc gọi quá nhanh\. Vui lòng thử lại sau (\d+) giây\.$/.exec(rawMessage);
  if (callRateMatch) {
    const seconds = Number.parseInt(callRateMatch[1] ?? '', 10);
    if (Number.isFinite(seconds) && seconds > 0) {
      const key: I18nKey =
        seconds === 1
          ? 'errors.patterns.callRateLimitedOne'
          : 'errors.patterns.callRateLimitedOther';
      return interpolateTemplate(getMessageByKey(messages, key), { seconds });
    }
  }

  const callDeclinedMatch =
    /^Người nhận vừa từ chối cuộc gọi\. Vui lòng thử lại sau (\d+) giây\.$/.exec(rawMessage);
  if (callDeclinedMatch) {
    const seconds = Number.parseInt(callDeclinedMatch[1] ?? '', 10);
    if (Number.isFinite(seconds) && seconds > 0) {
      const key: I18nKey =
        seconds === 1
          ? 'errors.patterns.callDeclinedCooldownOne'
          : 'errors.patterns.callDeclinedCooldownOther';
      return interpolateTemplate(getMessageByKey(messages, key), { seconds });
    }
  }

  return null;
}

export interface TranslateApiErrorInput {
  readonly code?: string | null;
  readonly message?: string | null;
  readonly retryAfterSeconds?: number | null;
  readonly fallbackKey?: I18nKey;
}

/**
 * Translate a backend API error payload (`code` + optional `message` / `retryAfterSeconds`)
 * into the active dictionary without modifying backend response contracts.
 */
export function translateApiError(
  input: TranslateApiErrorInput,
  messages: I18nMessages = viMessages,
): string {
  const rawMessage = typeof input.message === 'string' ? input.message.trim() : '';

  if (rawMessage.length > 0) {
    const exactKey = STATIC_MESSAGE_TO_KEY.get(rawMessage);
    if (exactKey) {
      return getMessageByKey(messages, exactKey);
    }

    const patternMatched = matchParameterizedServerMessage(rawMessage, messages);
    if (patternMatched) {
      return patternMatched;
    }
  }

  if (
    input.code === 'RATE_LIMITED' &&
    typeof input.retryAfterSeconds === 'number' &&
    Number.isFinite(input.retryAfterSeconds) &&
    input.retryAfterSeconds > 0
  ) {
    const seconds = Math.ceil(input.retryAfterSeconds);
    const key: I18nKey =
      seconds === 1
        ? 'errors.patterns.rateLimitedSecondsOne'
        : 'errors.patterns.rateLimitedSecondsOther';
    return interpolateTemplate(getMessageByKey(messages, key), { seconds });
  }

  if (isKnownApiErrorCode(input.code)) {
    return getMessageByKey(messages, API_ERROR_CODE_KEYS[input.code]);
  }

  if (input.fallbackKey) {
    return getMessageByKey(messages, input.fallbackKey);
  }

  return getMessageByKey(messages, 'errors.api.INTERNAL_ERROR');
}

/**
 * Translate a Zod schema or server field validation message into the active dictionary.
 */
export function translateValidationMessage(
  rawMessage: string | null | undefined,
  messages: I18nMessages = viMessages,
  fallbackKey: I18nKey = 'errors.api.VALIDATION_ERROR',
): string {
  const trimmed = typeof rawMessage === 'string' ? rawMessage.trim() : '';
  if (trimmed.length > 0) {
    const exactKey = STATIC_MESSAGE_TO_KEY.get(trimmed);
    if (exactKey) {
      return getMessageByKey(messages, exactKey);
    }
    const patternMatched = matchParameterizedServerMessage(trimmed, messages);
    if (patternMatched) {
      return patternMatched;
    }
  }
  return getMessageByKey(messages, fallbackKey);
}

/**
 * Translate a `details` array from a server `VALIDATION_ERROR` / `CONFLICT` payload
 * into a keyed field error record in the active dictionary.
 */
export function translateFieldDetails<TField extends string>(
  details: readonly ApiErrorDetail[] | undefined,
  messages: I18nMessages = viMessages,
): Partial<Record<TField, string>> {
  const nextErrors: Partial<Record<TField, string>> = {};
  if (!details) {
    return nextErrors;
  }
  for (const detail of details) {
    const key = detail.field as TField | undefined;
    if (key && !nextErrors[key]) {
      nextErrors[key] = translateValidationMessage(detail.message, messages);
    }
  }
  return nextErrors;
}

/**
 * Translate client-side E2EE crypto / PIN backup / encrypted media errors cleanly without jargon.
 */
export function translateE2eeError(
  error: unknown,
  messages: I18nMessages = viMessages,
  fallbackKey: I18nKey = 'messages.pinModal.errorGeneric',
): string {
  if (error instanceof E2eeCryptoError) {
    const exactKey = STATIC_MESSAGE_TO_KEY.get(error.message.trim());
    if (exactKey) {
      return getMessageByKey(messages, exactKey);
    }
    const codeKey = E2EE_ERROR_CODE_KEYS[error.code];
    if (codeKey) {
      return getMessageByKey(messages, codeKey);
    }
  }

  if (isBrowserFileReadError(error)) {
    return getMessageByKey(messages, 'errors.e2ee.MEDIA_READ_FAILED');
  }

  if (error instanceof Error) {
    const trimmed = error.message.trim();
    const exactKey = STATIC_MESSAGE_TO_KEY.get(trimmed);
    if (exactKey) {
      return getMessageByKey(messages, exactKey);
    }
    const patternMatched = matchParameterizedServerMessage(trimmed, messages);
    if (patternMatched) {
      return patternMatched;
    }
  }

  return getMessageByKey(messages, fallbackKey);
}
