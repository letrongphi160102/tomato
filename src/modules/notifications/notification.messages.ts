/**
 * Natural Vietnamese user-facing message catalog for the Notifications module.
 * Strictly free of technical jargon and milestone labels.
 */
export const NOTIFICATION_MESSAGES = Object.freeze({
  notFound: 'Không tìm thấy thông báo được yêu cầu.',
  validationFailed: 'Thông tin yêu cầu chưa hợp lệ. Vui lòng kiểm tra lại.',
  invalidCursor: 'Thông tin phân trang không hợp lệ.',
  invalidLimit: 'Số lượng thông báo yêu cầu không hợp lệ.',
  invalidReadPayload: 'Vui lòng chọn thông báo cần đánh dấu hoặc đánh dấu tất cả là đã đọc.',
  rateLimited: (retryAfterSeconds: number) =>
    `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${retryAfterSeconds} giây.`,
});
