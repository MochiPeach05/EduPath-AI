// The student's own rows as the readers of a student's CTĐT, standard and plan read them (the competency inputs, Xét tốt
// nghiệp, Lộ trình học tập): one text each, so Tổng quan, which runs them all in one snapshot, reads each row once there
// (db/reference-cache.ts snapshotReads; 2026-11-10).

/** The profile columns those readers use. */
export const PROFILE_SQL = "SELECT cohort_code,specialty,career_position_id,major_code FROM student_profiles WHERE user_id=$1";
/** The stored transcript as those readers use it. */
export const TRANSCRIPT_SQL = "SELECT version,parsed_data AS data,updated_at FROM student_transcripts WHERE user_id=$1";
/** The newest competency assessment with its whole result (roadmap/jobs.ts newestAssessment). */
export const NEWEST_ASSESSMENT_SQL = `SELECT id,created_at AS "createdAt",computed FROM stu_comp_assessments WHERE user_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1`;
// Both are big (24 kB and 156 kB as text) and read on every page load: through db/student-row-cache.ts the database sends
// them only when the row changed (2026-12-19). That cache knows these two texts: change them there too.
