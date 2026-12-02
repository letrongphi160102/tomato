export const FLAPPY_ORBS_MESSAGES = Object.freeze({
  notFound: 'Không tìm thấy lượt chơi yêu cầu.',
  validationFailed: 'Dữ liệu lượt chơi không hợp lệ.',
  rateLimited: (retryAfterSeconds: number) =>
    `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${retryAfterSeconds} giây.`,
  alreadyFinished: 'Lượt chơi này đã kết thúc trước đó.',
  runExpired: 'Lượt chơi này đã quá thời hạn. Hệ thống sẽ tạo lượt mới cho lần bay tiếp theo.',
  invalidRunTelemetry: 'Kết quả lượt chơi không thể xác thực. Vui lòng thử chơi lượt mới.',
  invalidDuration: 'Thời gian lượt chơi không hợp lệ.',
  runCompleted: 'Đã ghi nhận kết quả lượt chơi Flappy Orbs!',
});
