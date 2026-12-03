-- EduZone Komodo Word Rescue - Row Level Security (RLS) Policies

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT AS $$
  SELECT role_id FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE SQL SECURITY DEFINER STABLE;

-- Profiles: users read own profile; teachers read class students; super_admin reads/updates all
CREATE POLICY "profiles_read_own_or_admin" ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR public.current_user_role() IN ('super_admin', 'teacher')
  );

CREATE POLICY "profiles_update_own_or_admin" ON public.profiles
  FOR UPDATE USING (
    id = auth.uid() OR public.current_user_role() = 'super_admin'
  );

-- Classes: teachers manage own classes; students read classes they belong to
CREATE POLICY "classes_teacher_manage" ON public.classes
  FOR ALL USING (
    teacher_id = auth.uid() OR public.current_user_role() = 'super_admin'
  );

CREATE POLICY "classes_student_read" ON public.classes
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.class_members cm
      WHERE cm.class_id = classes.id AND cm.student_id = auth.uid()
    )
  );

-- Questions: published public questions readable by authenticated users; creators/admins manage own
CREATE POLICY "questions_read_published" ON public.questions
  FOR SELECT USING (
    (status = 'published' AND is_public = TRUE)
    OR creator_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
  );

CREATE POLICY "questions_manage_owner" ON public.questions
  FOR ALL USING (
    creator_id = auth.uid() OR public.current_user_role() = 'super_admin'
  );

-- Games: published games readable; creators/admins manage
CREATE POLICY "games_read" ON public.games
  FOR SELECT USING (
    status = 'published'
    OR creator_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
  );

CREATE POLICY "games_manage_owner" ON public.games
  FOR ALL USING (
    creator_id = auth.uid() OR public.current_user_role() = 'super_admin'
  );

-- Student scores: students can read own scores; only server/service role inserts verified scores
CREATE POLICY "student_scores_read" ON public.student_scores
  FOR SELECT USING (
    student_id = auth.uid()
    OR public.current_user_role() IN ('teacher', 'super_admin')
  );

-- Assignments: teachers manage own; students read assigned to their classes
CREATE POLICY "assignments_teacher_manage" ON public.assignments
  FOR ALL USING (
    teacher_id = auth.uid() OR public.current_user_role() = 'super_admin'
  );

CREATE POLICY "assignments_student_read" ON public.assignments
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.class_members cm
      WHERE cm.class_id = assignments.class_id AND cm.student_id = auth.uid()
    )
  );

-- Audit logs: Super Admin only
CREATE POLICY "audit_logs_admin_only" ON public.audit_logs
  FOR SELECT USING (public.current_user_role() = 'super_admin');
