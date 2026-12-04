export const DIARY_MESSAGES = Object.freeze({
  notFound: 'Không tìm thấy nội dung yêu cầu.',
  validationFailed: 'Thông tin nhập vào chưa hợp lệ. Vui lòng kiểm tra lại.',
  entryLocked: 'Đã hết thời gian chỉnh sửa nhật ký của ngày này.',
  versionConflict:
    'Nhật ký hôm nay vừa được cập nhật ở thiết bị khác. Hãy tải lại bản mới nhất trước khi lưu.',
  alreadyExistsToday:
    'Bạn đã viết nhật ký cho hôm nay rồi. Bạn có thể chỉnh sửa lại trang nhật ký hôm nay.',
  imageLimitReached: 'Mỗi trang nhật ký chỉ có thể đính kèm tối đa 6 ảnh.',
  imageUploadNotReady: 'Ảnh đính kèm chưa được tải lên hoàn tất. Vui lòng thử lại.',
  imageIntegrityMismatch: 'Ảnh tải lên không khớp kích thước hoặc dữ liệu đã khai báo.',
  imageInvalidContentType: 'Định dạng truyền tải ảnh không hợp lệ.',
  imageTooLarge: 'Ảnh đính kèm vượt quá giới hạn tối đa 10 MB.',
  imageQuotaReached: 'Bạn đang có quá nhiều ảnh chờ lưu. Vui lòng lưu hoặc thử lại sau ít phút.',
  imagePublicIdConflict: 'Mã ảnh tải lên đã tồn tại. Vui lòng thử lại.',
  entryPublicIdConflict: 'Mã trang nhật ký đã tồn tại. Vui lòng thử lại.',
  timezoneInvalid: 'Múi giờ không hợp lệ. Vui lòng chọn một múi giờ hợp lệ.',
  timezoneCooldown: 'Bạn chỉ có thể thay đổi múi giờ một lần mỗi 24 giờ. Vui lòng thử lại sau.',
  versionRequired: 'Thiếu phiên bản trang nhật ký để cập nhật an toàn.',
  rateLimited: (seconds: number) =>
    `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${Math.max(1, Math.ceil(seconds))} giây.`,
});
