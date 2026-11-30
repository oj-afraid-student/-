import 'server-only';

/** Only the server operator can configure teacher account IDs. */
export function isTeacherAccount(id: string) {
  return (process.env.ZHIXU_TEACHER_IDS ?? '')
    .split(',')
    .some((entry) => entry.trim().toLowerCase() === id);
}
