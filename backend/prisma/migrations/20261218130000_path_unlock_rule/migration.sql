-- Khóa mềm trên trang lộ trình theo điểm dự đoán của khóa liền trước
ALTER TABLE "learning_path_courses" ADD COLUMN "unlock_rule" JSONB;
