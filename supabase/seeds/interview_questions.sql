-- =============================================================================
-- Job Lagbe — Interview practice question bank (seed)
-- File: supabase/seeds/interview_questions.sql
--
-- 54 original questions in 10 categories, each with a model answer,
-- weighted concepts (keywords + synonyms), explanation and improvement tips.
-- backend: 5, communication: 5, general: 5, graduate: 5, hr_behavioral: 7, javascript: 6, marketing: 5, python: 5, react: 6, sql: 5
--
-- REQUIRES: supabase/migrations/20261206_005_interview_practice.sql
-- HOW TO RUN: Supabase Dashboard → SQL Editor → New query → paste → Run.
--
-- SAFE TO RE-RUN: each question has a stable "slug". Rows that already exist are
-- left untouched (ON CONFLICT DO NOTHING), so admin edits, deactivated questions
-- and all practice history are preserved. To deliberately reset one question to
-- this seed text, delete that row first (its practice answers are deleted too).
-- =============================================================================

begin;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('hr-tell-me-about-yourself', 'hr_behavioral', null, 'beginner', 'hr',
  $jl$Tell me about yourself.$jl$,
  $jl$[{"id": "background", "label": "Education or work background", "weight": 2, "keywords": ["graduated", "degree", "studied", "background", "worked as", "experience in", "currently working"]}, {"id": "skills", "label": "Relevant skills", "weight": 3, "keywords": ["skill", "skilled in", "good at", "strength", "proficient", "expertise"]}, {"id": "achievement", "label": "A concrete achievement", "weight": 2, "keywords": ["achieved", "accomplished", "led", "built", "building", "delivered", "improved", "increased", "reduced", "won", "proud of"]}, {"id": "fit", "label": "Link to this role", "weight": 2, "keywords": ["this role", "this position", "this job", "your company", "your team", "contribute"]}, {"id": "goal", "label": "Career direction", "weight": 1, "keywords": ["goal", "looking for", "next step", "grow", "career"]}]$jl$::jsonb,
  $jl$I recently graduated with a degree in Computer Science, and for the last year I have worked as a junior web developer at a small agency. My main skills are JavaScript, React and clear communication with clients. One achievement I am proud of is building a booking system that reduced manual phone bookings by about 40 percent. I am now looking for a role where I can grow as a frontend developer, and this position fits well because your team builds products used by thousands of people, where I believe I can contribute quickly.$jl$,
  $jl$A strong answer is a short professional summary: background, two or three relevant skills, one concrete achievement, and why this role is the logical next step. It avoids a life story and stays under about two minutes.$jl$,
  $jl$["Follow the order present → past → future: what you do now, what you did before, what you want next.", "Include one measurable achievement instead of listing duties.", "Finish by connecting your skills to this specific role."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('hr-strengths', 'hr_behavioral', null, 'beginner', 'hr',
  $jl$What are your greatest strengths?$jl$,
  $jl$[{"id": "strength", "label": "A clearly named strength", "weight": 3, "keywords": ["strength", "strongest", "good at", "skilled at", "excel"]}, {"id": "example", "label": "A real example", "weight": 3, "keywords": ["for example", "for instance", "once", "when i", "in my last", "recently"]}, {"id": "result", "label": "The result it produced", "weight": 2, "keywords": ["result", "as a result", "which led", "helped", "improved", "saved", "increased"]}, {"id": "relevance", "label": "Relevance to the job", "weight": 2, "keywords": ["this role", "this job", "this position", "your team", "useful here", "relevant"]}]$jl$::jsonb,
  $jl$One of my greatest strengths is organisation. For example, in my last internship our team kept missing deadlines because tasks were tracked in chat messages. I set up a simple task board and a weekly check-in, and as a result we delivered the next three projects on time. I think this strength is relevant to this role because coordinating several tasks at once is a big part of the job.$jl$,
  $jl$Good answers name one or two strengths that matter for the job and prove them with a short story and an outcome, rather than listing adjectives.$jl$,
  $jl$["Pick strengths that match the job description.", "Back each strength with a specific situation and its result.", "Avoid generic words like \"hardworking\" without proof."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('hr-weakness', 'hr_behavioral', null, 'intermediate', 'hr',
  $jl$What is your greatest weakness?$jl$,
  $jl$[{"id": "weakness", "label": "An honest, real weakness", "weight": 3, "keywords": ["weakness", "struggle", "not naturally", "area to improve", "used to find it hard", "challenge for me"]}, {"id": "awareness", "label": "Self-awareness about its impact", "weight": 2, "keywords": ["realised", "realized", "noticed", "feedback", "affected", "impact"]}, {"id": "action", "label": "Steps taken to improve", "weight": 3, "keywords": ["working on", "improve", "started", "practice", "course", "learning", "steps"]}, {"id": "progress", "label": "Evidence of progress", "weight": 2, "keywords": ["now", "progress", "better", "since then", "improved"]}]$jl$::jsonb,
  $jl$My weakness has been public speaking. I noticed in university that I avoided presenting, and feedback from a professor showed it was limiting how my ideas came across. I started practising by volunteering to present in team meetings and joined a short presentation course. Now I can present comfortably to small groups, and I am still working on speaking to larger audiences.$jl$,
  $jl$Interviewers want honesty plus growth. A good answer names a real but non-critical weakness, shows you understand its impact, and explains concrete steps and progress.$jl$,
  $jl$["Avoid disguised strengths like \"I work too hard\".", "Choose a weakness that is not essential for the role.", "Spend most of the answer on what you are doing to improve."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('hr-conflict-coworker', 'hr_behavioral', null, 'intermediate', 'behavioral',
  $jl$Describe a time you had a conflict with a coworker. How did you handle it?$jl$,
  $jl$[{"id": "situation", "label": "The situation (STAR: Situation)", "weight": 2, "keywords": ["situation", "disagreed", "disagreement", "conflict", "we had different"]}, {"id": "listen", "label": "Listening to the other person", "weight": 3, "keywords": ["listened", "understand their", "their perspective", "their point of view", "asked them"]}, {"id": "private", "label": "Calm, private conversation", "weight": 2, "keywords": ["privately", "one on one", "calmly", "spoke with", "talked to"]}, {"id": "solution", "label": "A shared solution or compromise", "weight": 3, "keywords": ["compromise", "agreed", "solution", "middle ground", "worked out"]}, {"id": "result", "label": "Outcome and lesson", "weight": 2, "keywords": ["result", "as a result", "learned", "relationship", "since then"]}]$jl$::jsonb,
  $jl$In a group project, a teammate and I disagreed about whether to add a new feature close to the deadline. Instead of arguing in the group chat, I asked to speak with her one on one and listened to her perspective. She was worried the product looked too simple. We agreed on a compromise: we shipped the core features on time and listed her feature as the first improvement. As a result we met the deadline, kept a good working relationship, and I learned to address disagreements early and privately.$jl$,
  $jl$This follows the STAR method (Situation, Task, Action, Result) and shows maturity: listening, staying calm, focusing on the shared goal, and ending with a positive outcome and lesson.$jl$,
  $jl$["Use the STAR structure: Situation, Task, Action, Result.", "Never blame the other person; focus on what you did.", "Show that you listened before proposing a solution."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('hr-failure', 'hr_behavioral', null, 'intermediate', 'behavioral',
  $jl$Tell me about a time you failed or made a mistake.$jl$,
  $jl$[{"id": "mistake", "label": "Owning a specific mistake", "weight": 3, "keywords": ["mistake", "failed", "my fault", "i forgot", "i missed", "went wrong", "took responsibility", "i did not check", "error"]}, {"id": "fix", "label": "What you did to fix it", "weight": 3, "keywords": ["fixed", "corrected", "informed", "told my manager", "immediately", "resolved"]}, {"id": "lesson", "label": "What you learned", "weight": 3, "keywords": ["learned", "lesson", "taught me", "now i", "since then"]}, {"id": "prevent", "label": "How you prevent it now", "weight": 2, "keywords": ["checklist", "double check", "process", "prevent", "never again", "review"]}]$jl$::jsonb,
  $jl$During my internship I sent a client report with outdated sales figures because I did not check which file version I was using. When I noticed, I immediately told my manager, sent the client a corrected version with a short apology, and explained what had changed. I learned that speed is useless without accuracy. Since then I use a short checklist before sending anything external, including confirming the data source and date.$jl$,
  $jl$A good answer takes responsibility without excuses, shows quick corrective action, and proves the lesson changed your behaviour.$jl$,
  $jl$["Pick a real, moderate mistake — not a disaster and not a fake one.", "Show ownership: say \"I\", not \"we\" or \"they\".", "End with the process you now follow to avoid repeating it."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('hr-teamwork', 'hr_behavioral', null, 'beginner', 'behavioral',
  $jl$Give an example of how you worked effectively in a team.$jl$,
  $jl$[{"id": "role", "label": "Your role in the team", "weight": 3, "keywords": ["my role", "i was responsible", "i handled", "i took charge", "my part"]}, {"id": "collaboration", "label": "Collaboration and communication", "weight": 3, "keywords": ["collaborated", "communicated", "coordinated", "shared", "helped", "supported"]}, {"id": "goal", "label": "The shared goal", "weight": 2, "keywords": ["goal", "deadline", "project", "target", "objective"]}, {"id": "result", "label": "The team result", "weight": 2, "keywords": ["result", "delivered", "completed", "achieved", "successful", "grade", "award"]}]$jl$::jsonb,
  $jl$In my final-year project, five of us built a mobile app for a local clinic. My role was the backend and keeping the team coordinated. We communicated daily in a short stand-up, shared tasks on a board, and I helped a teammate who was stuck on the login screen. The goal was a working demo in eight weeks, and we delivered it a week early, received the highest grade in the class, and the clinic started a pilot.$jl$,
  $jl$The answer makes your individual contribution clear while showing that you communicate, support others, and care about the team outcome.$jl$,
  $jl$["Explain your specific role, not only what \"we\" did.", "Mention how the team communicated.", "Finish with a concrete team result."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('hr-pressure', 'hr_behavioral', null, 'intermediate', 'behavioral',
  $jl$How do you handle pressure and tight deadlines?$jl$,
  $jl$[{"id": "prioritise", "label": "Prioritising tasks", "weight": 3, "keywords": ["prioritize", "prioritise", "priority", "most important", "urgent"]}, {"id": "plan", "label": "Planning and breaking work down", "weight": 2, "keywords": ["plan", "break it down", "smaller tasks", "schedule", "timeline"]}, {"id": "communicate", "label": "Communicating early", "weight": 2, "keywords": ["communicate", "update", "inform", "let my manager know", "ask for help"]}, {"id": "calm", "label": "Staying calm and focused", "weight": 2, "keywords": ["calm", "focused", "stay positive", "composed", "stress"]}, {"id": "example", "label": "A real example", "weight": 2, "keywords": ["for example", "for instance", "once", "last semester", "in my last"]}]$jl$::jsonb,
  $jl$I stay calm by turning the pressure into a plan. I list everything that needs doing, prioritise by impact and deadline, and break big tasks into smaller steps. If I see a risk of missing the deadline, I communicate early with my manager rather than at the last minute. For example, during exam week I also had a part-time job deadline; I planned each day in two-hour blocks, told my supervisor in advance, and delivered both on time.$jl$,
  $jl$Interviewers look for a repeatable method — prioritise, plan, communicate — plus evidence you have used it.$jl$,
  $jl$["Describe a method, not just \"I work well under pressure\".", "Mention telling stakeholders early when a deadline is at risk.", "Support your method with one real example."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('gen-why-this-job', 'general', null, 'beginner', 'hr',
  $jl$Why do you want this job?$jl$,
  $jl$[{"id": "company", "label": "Knowledge of the company", "weight": 3, "keywords": ["your company", "your mission", "your products", "i researched", "known for", "your customers"]}, {"id": "role", "label": "Interest in the role itself", "weight": 2, "keywords": ["this role", "this position", "responsibilities", "the work"]}, {"id": "skills", "label": "Matching skills", "weight": 3, "keywords": ["my skills", "my experience", "i can bring", "background in", "strengths"]}, {"id": "growth", "label": "Growth and long-term interest", "weight": 2, "keywords": ["grow", "learn", "develop", "long term", "career"]}]$jl$::jsonb,
  $jl$I researched your company and I like that your products help small shops sell online, which matches my interest in e-commerce. The role involves building customer-facing features, which is exactly the work I enjoy. My experience with React and my internship on an online store mean I can bring practical skills from day one. I also see this as a place where I can learn from an experienced team and grow over the long term.$jl$,
  $jl$A good answer connects three things: what the company does, what the role involves, and what you bring — showing genuine, researched interest rather than "I need a job".$jl$,
  $jl$["Mention something specific you learned about the company.", "Connect your skills directly to the job description.", "Avoid answers focused only on salary or location."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('gen-why-hire-you', 'general', null, 'intermediate', 'hr',
  $jl$Why should we hire you?$jl$,
  $jl$[{"id": "skills", "label": "Relevant skills", "weight": 3, "keywords": ["skills", "experience", "qualified", "background", "expertise"]}, {"id": "evidence", "label": "Proof from past results", "weight": 3, "keywords": ["for example", "achieved", "delivered", "improved", "increased", "built"]}, {"id": "unique", "label": "What makes you different", "weight": 2, "keywords": ["unique", "unlike", "combination", "stand out", "different", "also"]}, {"id": "value", "label": "Value to the employer", "weight": 2, "keywords": ["add value", "contribute", "help your team", "benefit", "from day one"]}]$jl$::jsonb,
  $jl$You need someone who can build reliable web features and communicate clearly with clients. I have two years of React experience, and in my last role I delivered a dashboard that cut reporting time in half. What makes me different is the combination of technical skills and customer-facing experience from my earlier support job, so I understand users as well as code. I am confident I can contribute from day one and keep improving with your team.$jl$,
  $jl$This is a short sales pitch: match the employer’s needs, prove it with a result, and add one differentiator.$jl$,
  $jl$["Start by restating what the employer needs.", "Give one measurable result as proof.", "Name one thing that sets you apart from other candidates."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('gen-five-years', 'general', null, 'beginner', 'hr',
  $jl$Where do you see yourself in five years?$jl$,
  $jl$[{"id": "growth", "label": "Professional growth", "weight": 3, "keywords": ["grow", "grown", "growth", "develop", "deepen", "improve", "learn", "progress"]}, {"id": "responsibility", "label": "More responsibility or expertise", "weight": 3, "keywords": ["responsibility", "lead", "senior", "mentor", "expert", "specialise", "specialize"]}, {"id": "company", "label": "Growing with this company", "weight": 2, "keywords": ["this company", "here", "your team", "with you", "organisation", "organization"]}, {"id": "realistic", "label": "A realistic, related plan", "weight": 2, "keywords": ["realistic", "step by step", "skills", "certification", "goal"]}]$jl$::jsonb,
  $jl$In five years I see myself as a strong, experienced developer who has grown into more responsibility — for example leading small features and mentoring new juniors. I would like to build that growth here, because your team works on the kind of products I want to specialise in. Step by step, I plan to deepen my backend skills and earn a cloud certification along the way.$jl$,
  $jl$Employers want ambition that fits the company. A good answer shows realistic growth in the same field and interest in staying.$jl$,
  $jl$["Show ambition that fits this career path.", "Mention growing with this company rather than leaving.", "Keep it realistic and specific to skills you want to build."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('gen-salary-expectations', 'general', null, 'intermediate', 'hr',
  $jl$What are your salary expectations?$jl$,
  $jl$[{"id": "research", "label": "Market research", "weight": 3, "keywords": ["research", "market rate", "industry average", "similar roles", "salary survey"]}, {"id": "range", "label": "A reasonable range", "weight": 3, "keywords": ["range", "between", "around", "expect", "bdt", "taka"]}, {"id": "flexible", "label": "Flexibility and total package", "weight": 2, "keywords": ["flexible", "negotiable", "open to", "benefits", "total package", "overall"]}, {"id": "value", "label": "Linking to your value", "weight": 2, "keywords": ["experience", "skills", "responsibilities", "value", "contribution"]}]$jl$::jsonb,
  $jl$Based on my research into similar roles in Dhaka and my two years of experience, I am expecting a range of around 50,000 to 60,000 taka per month. I am flexible, and I would also consider the total package, such as training opportunities and benefits. Most importantly, I want the salary to reflect the responsibilities of the role and the value I can bring.$jl$,
  $jl$A good answer shows you did market research, gives a reasonable range instead of a single number, and remains open to discussing the overall offer.$jl$,
  $jl$["Research typical pay for the role and location beforehand.", "Give a range rather than one fixed number.", "Mention flexibility and the full package, not only base pay."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('gen-questions-for-us', 'general', null, 'beginner', 'hr',
  $jl$Do you have any questions for us?$jl$,
  $jl$[{"id": "yes", "label": "Having prepared questions", "weight": 2, "keywords": ["yes", "i would like to ask", "i have a few", "my question"]}, {"id": "role", "label": "About the role or success", "weight": 3, "keywords": ["day to day", "typical day", "success look like", "first three months", "expectations"]}, {"id": "team", "label": "About the team or culture", "weight": 3, "keywords": ["team", "culture", "work together", "manager", "colleagues"]}, {"id": "growth", "label": "About learning and growth", "weight": 2, "keywords": ["training", "learning", "growth", "mentoring", "development", "career path"]}]$jl$::jsonb,
  $jl$Yes, I have a few. What does a typical day look like for someone in this role, and what would success look like in the first three months? How does the team work together — for example, how are tasks planned and reviewed? And what training or mentoring opportunities are available for new team members?$jl$,
  $jl$Asking thoughtful questions shows interest and preparation. Strong questions focus on the work, the team, and growth — not on holidays or salary in a first interview.$jl$,
  $jl$["Always prepare two or three questions in advance.", "Ask about success in the role and how the team works.", "Save salary and leave questions for later stages unless they ask."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('comm-explain-complex', 'communication', null, 'intermediate', 'behavioral',
  $jl$How would you explain a complex technical topic to a non-technical person?$jl$,
  $jl$[{"id": "audience", "label": "Understanding the audience", "weight": 3, "keywords": ["audience", "their level", "what they already know", "background", "non technical"]}, {"id": "simple", "label": "Simple language without jargon", "weight": 3, "keywords": ["simple language", "avoid jargon", "plain language", "simple words", "no jargon"]}, {"id": "analogy", "label": "Analogies or examples", "weight": 2, "keywords": ["analogy", "example", "compare it to", "like a", "real world"]}, {"id": "check", "label": "Checking understanding", "weight": 2, "keywords": ["check understanding", "ask questions", "feedback", "confirm", "any questions"]}]$jl$::jsonb,
  $jl$First I think about my audience and what they already know. Then I use simple language and avoid jargon, focusing on why the topic matters to them rather than every detail. Analogies help a lot — for example, I explain a database index as being like the index at the back of a book. Finally I check understanding by asking if they have questions or by asking them to summarise it in their own words.$jl$,
  $jl$Clear communicators adapt to the listener, remove jargon, use analogies, and confirm understanding — which is what this answer shows.$jl$,
  $jl$["Start by considering what the listener already knows.", "Use an everyday analogy.", "Mention how you confirm the person understood."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('comm-difficult-customer', 'communication', null, 'beginner', 'behavioral',
  $jl$How do you handle a difficult or angry person?$jl$,
  $jl$[{"id": "calm", "label": "Staying calm and professional", "weight": 3, "keywords": ["stay calm", "calm", "professional", "patient", "not take it personally"]}, {"id": "listen", "label": "Listening actively", "weight": 3, "keywords": ["listen", "active listening", "let them explain", "hear them out"]}, {"id": "empathy", "label": "Showing empathy", "weight": 2, "keywords": ["empathy", "understand how", "acknowledge", "apologise", "apologize", "i understand"]}, {"id": "solution", "label": "Finding a solution", "weight": 2, "keywords": ["solution", "resolve", "options", "next steps", "follow up", "fix"]}]$jl$::jsonb,
  $jl$I stay calm and professional and remember that the frustration is usually about the situation, not me. I listen actively and let the person explain fully without interrupting. Then I acknowledge their feelings — for example, "I understand why that is frustrating." After that I focus on a solution: I explain the options, agree on next steps, and follow up to make sure the problem is resolved.$jl$,
  $jl$The answer follows a reliable de-escalation pattern: calm, listen, empathise, solve, follow up.$jl$,
  $jl$["Show you stay calm and do not take it personally.", "Mention listening before responding.", "End with a concrete resolution and follow-up."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('ps-approach-problem', 'communication', null, 'intermediate', 'behavioral',
  $jl$Walk me through how you approach solving a problem you have never seen before.$jl$,
  $jl$[{"id": "understand", "label": "Understanding and defining the problem", "weight": 3, "keywords": ["understand the problem", "define", "clarify", "requirements", "ask questions", "root cause"]}, {"id": "research", "label": "Researching and gathering information", "weight": 2, "keywords": ["research", "gather information", "documentation", "data", "investigate"]}, {"id": "break", "label": "Breaking it into smaller parts", "weight": 2, "keywords": ["break it down", "smaller parts", "step by step", "smaller problems"]}, {"id": "options", "label": "Comparing options", "weight": 2, "keywords": ["options", "alternatives", "pros and cons", "trade off", "compare"]}, {"id": "test", "label": "Testing and reviewing the result", "weight": 2, "keywords": ["test", "evaluate", "measure", "review", "iterate", "learn"]}]$jl$::jsonb,
  $jl$First I make sure I understand the problem: I clarify the goal and ask questions until I can describe it in one sentence. Then I research — reading documentation, looking at data, or asking someone who has seen something similar. I break the problem into smaller parts, think of a few options and compare their pros and cons. I pick one, try it on a small scale, test whether it actually solves the problem, and iterate if needed.$jl$,
  $jl$A structured, repeatable approach — define, research, decompose, compare, test — is what interviewers look for.$jl$,
  $jl$["Describe a clear sequence of steps.", "Mention clarifying the problem before solving it.", "Include testing or measuring the result."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('ps-prioritise-tasks', 'communication', null, 'beginner', 'behavioral',
  $jl$You have several urgent tasks at the same time. How do you decide what to do first?$jl$,
  $jl$[{"id": "impact", "label": "Impact and urgency", "weight": 3, "keywords": ["impact", "urgent", "important", "urgency", "deadline", "priority matrix", "eisenhower"]}, {"id": "list", "label": "Listing and estimating tasks", "weight": 2, "keywords": ["list", "estimate", "how long", "to do list", "write down"]}, {"id": "stakeholders", "label": "Checking with stakeholders", "weight": 3, "keywords": ["manager", "stakeholder", "ask", "clarify priorities", "communicate"]}, {"id": "delegate", "label": "Delegating or rescheduling", "weight": 2, "keywords": ["delegate", "delegated", "reschedule", "rescheduled", "postpone", "ask for help", "negotiate"]}]$jl$::jsonb,
  $jl$I start by listing all the tasks and estimating how long each will take. Then I rank them by impact and urgency — what affects customers or other people most, and what has the closest deadline. If two tasks seem equally important, I check with my manager to clarify priorities instead of guessing. When it is clearly too much, I ask whether something can be delegated or rescheduled, and I keep everyone updated.$jl$,
  $jl$Good prioritisation is visible, based on impact and deadlines, and involves the people affected.$jl$,
  $jl$["Name a criterion such as impact versus urgency.", "Mention confirming priorities with your manager.", "Show you communicate when something must move."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('comm-feedback', 'communication', null, 'intermediate', 'behavioral',
  $jl$How do you respond to criticism or negative feedback?$jl$,
  $jl$[{"id": "listen", "label": "Listening without defending", "weight": 3, "keywords": ["listen", "not defensive", "without interrupting", "open minded", "open"]}, {"id": "clarify", "label": "Asking clarifying questions", "weight": 2, "keywords": ["clarify", "ask questions", "examples", "understand"]}, {"id": "thank", "label": "Appreciating the feedback", "weight": 2, "keywords": ["thank", "appreciate", "grateful", "opportunity"]}, {"id": "act", "label": "Acting on it", "weight": 3, "keywords": ["act on", "improve", "change", "apply", "follow up", "plan"]}]$jl$::jsonb,
  $jl$I see feedback as useful information. I listen without being defensive and ask for specific examples so I understand exactly what to change. I thank the person, because giving honest feedback is not easy. Then I act on it: I make a small plan, apply it, and follow up later to check whether things have improved. For example, after a manager said my emails were too long, I started using bullet points and a clear first line.$jl$,
  $jl$Strong candidates welcome feedback, clarify it, and visibly change behaviour.$jl$,
  $jl$["Show you stay open rather than defensive.", "Mention asking for specific examples.", "Include a real change you made after feedback."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('js-let-const-var', 'javascript', $jl$Frontend Developer$jl$, 'beginner', 'technical',
  $jl$What is the difference between var, let and const in JavaScript?$jl$,
  $jl$[{"id": "scope", "label": "Block scope vs function scope", "weight": 3, "keywords": ["block scope", "block scoped", "function scope", "function scoped"]}, {"id": "reassign", "label": "const cannot be reassigned", "weight": 3, "keywords": ["reassign", "reassigned", "cannot change the binding", "constant reference"]}, {"id": "hoisting", "label": "Hoisting and temporal dead zone", "weight": 2, "keywords": ["hoisting", "hoisted", "temporal dead zone", "tdz", "undefined before"]}, {"id": "mutable", "label": "const objects are still mutable", "weight": 2, "keywords": ["mutate", "mutated", "mutable", "object properties", "array contents", "can still change"]}]$jl$::jsonb,
  $jl$var is function scoped and is hoisted with the value undefined, so it can be used before its declaration. let and const are block scoped — they only exist inside the nearest { } block — and they are in a temporal dead zone until declared, which prevents accidental early use. The difference between let and const is that a const variable cannot be reassigned. However, a const object or array can still be mutated: you can change its properties or contents, just not point the variable at a new value. In modern code you use const by default, let when you need to reassign, and avoid var.$jl$,
  $jl$The key points are scope, reassignment, hoisting, and the common misunderstanding that const makes objects immutable.$jl$,
  $jl$["Explain block scope versus function scope.", "Mention hoisting and the temporal dead zone.", "Clarify that const prevents reassignment, not mutation."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('js-closures', 'javascript', $jl$Frontend Developer$jl$, 'intermediate', 'technical',
  $jl$What is a closure in JavaScript? Give an example of when it is useful.$jl$,
  $jl$[{"id": "function", "label": "A function with access to its outer scope", "weight": 3, "keywords": ["inner function", "function inside", "nested function", "outer function", "outer scope"]}, {"id": "remember", "label": "Remembering variables after the outer function returns", "weight": 3, "keywords": ["remembers", "retains access", "still has access", "after the outer function returns", "lexical scope", "lexical environment"]}, {"id": "private", "label": "Private data / encapsulation", "weight": 2, "keywords": ["private", "encapsulation", "data hiding", "counter"]}, {"id": "use", "label": "A practical use case", "weight": 2, "keywords": ["event handler", "callback", "factory", "memoization", "debounce", "module pattern"]}]$jl$::jsonb,
  $jl$A closure is a function that keeps access to the variables of the outer scope where it was created, even after that outer function has returned. JavaScript functions remember their lexical environment. A common use is private data: a createCounter function can declare let count = 0 and return an inner function that increments it — nothing outside can change count directly. Closures are also used in callbacks and event handlers, and in utilities like debounce, which remembers a timer between calls.$jl$,
  $jl$The answer defines closures correctly (lexical scope retained after return) and gives practical uses such as encapsulation and callbacks.$jl$,
  $jl$["Say that the inner function keeps access to outer variables after the outer function returns.", "Give a small concrete example such as a counter.", "Mention a real use like event handlers or debounce."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('js-equality', 'javascript', $jl$Frontend Developer$jl$, 'beginner', 'technical',
  $jl$What is the difference between == and === in JavaScript?$jl$,
  $jl$[{"id": "strict", "label": "=== is strict equality", "weight": 3, "keywords": ["strict equality", "strictly equal", "triple equals", "both value and type"]}, {"id": "coercion", "label": "== performs type coercion", "weight": 3, "keywords": ["type coercion", "coercion", "converts types", "type conversion", "loose equality"]}, {"id": "example", "label": "An example of surprising results", "weight": 2, "keywords": ["0 == false", "null == undefined", "example", "for example"]}, {"id": "prefer", "label": "Prefer === in practice", "weight": 2, "keywords": ["prefer", "always use", "best practice", "recommended"]}]$jl$::jsonb,
  $jl$=== is strict equality: it returns true only if both the value and the type are the same. == is loose equality: it performs type coercion, converting the values to a common type before comparing. That leads to surprising results — for example, 0 == false and "1" == 1 are both true, and null == undefined is true. Best practice is to always use === unless you deliberately want coercion, because it makes code more predictable.$jl$,
  $jl$Covers strict vs loose equality, coercion, examples, and the practical recommendation.$jl$,
  $jl$["Mention type coercion by name.", "Give one surprising example such as 0 == false.", "State which one you use in practice and why."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('js-promises-async', 'javascript', $jl$Frontend Developer$jl$, 'intermediate', 'technical',
  $jl$Explain Promises and async/await in JavaScript.$jl$,
  $jl$[{"id": "promise", "label": "A Promise represents a future value", "weight": 3, "keywords": ["future value", "eventual result", "asynchronous operation", "placeholder"]}, {"id": "states", "label": "Pending, fulfilled, rejected", "weight": 2, "keywords": ["pending", "fulfilled", "resolved", "rejected", "states"]}, {"id": "then", "label": ".then and .catch", "weight": 2, "keywords": ["then", "catch", "chain", "chaining"]}, {"id": "await", "label": "async/await syntax", "weight": 3, "keywords": ["async", "await", "syntactic sugar", "looks synchronous", "pause"]}, {"id": "errors", "label": "Error handling with try/catch", "weight": 2, "keywords": ["try catch", "try and catch", "error handling", "handle errors"]}]$jl$::jsonb,
  $jl$A Promise is an object that represents the eventual result of an asynchronous operation, such as a network request. It starts pending and becomes either fulfilled with a value or rejected with an error. You handle the result with .then and errors with .catch, and you can chain them. async/await is syntactic sugar over Promises: inside an async function you can await a Promise, which pauses that function until the Promise settles, so the code reads like synchronous code. Errors are handled with try/catch around the await.$jl$,
  $jl$Explains what a Promise is, its states, consumption with then/catch, and how async/await builds on it with try/catch for errors.$jl$,
  $jl$["Describe the three Promise states.", "Explain that async/await is built on Promises.", "Mention error handling with try/catch or .catch."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('ts-why-typescript', 'javascript', $jl$Frontend Developer$jl$, 'beginner', 'technical',
  $jl$What is TypeScript and why would you use it?$jl$,
  $jl$[{"id": "superset", "label": "A typed superset of JavaScript", "weight": 3, "keywords": ["superset", "adds types", "static types", "typed javascript", "static typing"]}, {"id": "compile", "label": "Compiles to JavaScript", "weight": 2, "keywords": ["compiles to javascript", "compiled", "transpiles", "compile time"]}, {"id": "errors", "label": "Catches errors early", "weight": 3, "keywords": ["catch errors", "errors early", "before runtime", "type errors", "bugs"]}, {"id": "tooling", "label": "Better tooling and maintainability", "weight": 2, "keywords": ["autocomplete", "intellisense", "refactor", "maintainable", "readability", "documentation"]}]$jl$::jsonb,
  $jl$TypeScript is a superset of JavaScript that adds static types. It compiles to plain JavaScript, so it runs anywhere JavaScript runs. The main benefit is catching errors early: the compiler warns you at compile time if you pass the wrong type or misspell a property, instead of discovering the bug at runtime. Types also improve tooling — autocomplete and safe refactoring — and make large codebases more maintainable because the types document how data is shaped.$jl$,
  $jl$A complete answer defines TypeScript, notes that it compiles to JavaScript, and explains the practical benefits.$jl$,
  $jl$["Say it is a superset of JavaScript with static types.", "Explain that errors are caught before runtime.", "Mention tooling benefits such as autocomplete and refactoring."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('ts-interface-vs-type', 'javascript', $jl$Frontend Developer$jl$, 'advanced', 'technical',
  $jl$In TypeScript, what is the difference between an interface and a type alias?$jl$,
  $jl$[{"id": "shape", "label": "Both describe object shapes", "weight": 2, "keywords": ["object shape", "describe objects", "both can", "shape of"]}, {"id": "merge", "label": "Interfaces support declaration merging", "weight": 3, "keywords": ["declaration merging", "merged", "reopen", "extend later"]}, {"id": "union", "label": "Type aliases support unions and other types", "weight": 3, "keywords": ["union", "intersection", "primitive", "tuple", "mapped type", "conditional type"]}, {"id": "extends", "label": "Extending: extends vs &", "weight": 2, "keywords": ["extends", "intersection", "& operator", "inherit"]}, {"id": "preference", "label": "A sensible preference", "weight": 1, "keywords": ["prefer", "convention", "consistency", "team style"]}]$jl$::jsonb,
  $jl$Both interfaces and type aliases can describe the shape of an object, and in many cases they are interchangeable. The differences: interfaces support declaration merging — if you declare the same interface twice, TypeScript merges them, which is useful for extending library types. Type aliases are more flexible: they can name unions, intersections, primitives, tuples, and mapped or conditional types, which interfaces cannot. Interfaces extend with the extends keyword, while types are combined with the & intersection operator. Many teams use interfaces for object shapes and type aliases for unions, and mainly aim for consistency.$jl$,
  $jl$Shows the overlap, the two key differences (declaration merging vs unions and other complex types), and a practical convention.$jl$,
  $jl$["Mention declaration merging for interfaces.", "Mention unions as something only type aliases can express.", "Explain how each one is extended or combined."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('react-what-is-react', 'react', $jl$Frontend Developer$jl$, 'beginner', 'technical',
  $jl$What is React?$jl$,
  $jl$[{"id": "library", "label": "JavaScript library", "weight": 2, "keywords": ["javascript library", "js library", "ui library", "library"]}, {"id": "ui", "label": "Building user interfaces", "weight": 2, "keywords": ["user interface", "ui", "frontend", "front end", "views"]}, {"id": "components", "label": "Reusable components", "weight": 2, "keywords": ["reusable component", "component", "building blocks"]}, {"id": "updates", "label": "State changes and UI updates", "weight": 2, "keywords": ["state", "virtual dom", "re render", "updates the ui", "efficiently update", "declarative"]}]$jl$::jsonb,
  $jl$React is a JavaScript library for building user interfaces. It allows developers to create reusable components and update the UI efficiently when application data changes. You describe what the UI should look like for a given state, and React updates the page for you when the state changes, using a virtual DOM to apply only the necessary changes.$jl$,
  $jl$This captures the four core ideas: library (not a framework), user interfaces, reusable components, and declarative updates when state changes.$jl$,
  $jl$["Say whether React is a library or a framework.", "Mention components as the building blocks.", "Explain what happens when state changes."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('react-state-vs-props', 'react', $jl$Frontend Developer$jl$, 'beginner', 'technical',
  $jl$What is the difference between state and props in React?$jl$,
  $jl$[{"id": "props", "label": "Props are passed from parent", "weight": 3, "keywords": ["props", "passed from the parent", "passed down", "parent component", "arguments"]}, {"id": "readonly", "label": "Props are read-only", "weight": 2, "keywords": ["read only", "immutable", "should not modify", "cannot change props"]}, {"id": "state", "label": "State is internal and managed by the component", "weight": 3, "keywords": ["state", "internal", "owned by the component", "local data", "usestate"]}, {"id": "rerender", "label": "Changing state re-renders", "weight": 2, "keywords": ["re render", "rerender", "triggers a render", "updates the ui", "setstate"]}]$jl$::jsonb,
  $jl$Props are inputs passed from a parent component to a child, like function arguments. They are read-only from the child’s point of view — the child should not modify them. State is data owned and managed inside a component, for example with useState, and it represents things that change over time, like form input or whether a menu is open. When state changes, React re-renders the component. Often a parent keeps something in state and passes it down to children as props.$jl$,
  $jl$The answer contrasts ownership (parent vs component), mutability, and the re-render behaviour, and shows how they work together.$jl$,
  $jl$["Explain who owns props versus state.", "Mention that props are read-only.", "Say that updating state causes a re-render."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('react-useeffect', 'react', $jl$Frontend Developer$jl$, 'intermediate', 'technical',
  $jl$What is the useEffect hook used for, and how does its dependency array work?$jl$,
  $jl$[{"id": "side", "label": "Running side effects", "weight": 3, "keywords": ["side effect", "data fetching", "fetch data", "subscriptions", "timers", "outside react"]}, {"id": "after", "label": "Runs after render", "weight": 2, "keywords": ["after render", "after rendering", "after the component renders", "after paint"]}, {"id": "deps", "label": "Dependency array controls re-running", "weight": 3, "keywords": ["dependency array", "dependencies", "runs again when", "empty array", "only once"]}, {"id": "cleanup", "label": "Cleanup function", "weight": 2, "keywords": ["cleanup", "clean up", "return a function", "unsubscribe", "unmount"]}]$jl$::jsonb,
  $jl$useEffect lets a component run side effects — work that reaches outside React’s rendering, like fetching data, setting up subscriptions or timers. The effect runs after the component renders. The dependency array controls when it runs again: with an empty array it runs once after the first render; with values listed it runs again whenever one of them changes; with no array it runs after every render. If the effect returns a function, React calls that cleanup function before running the effect again and when the component unmounts, for example to unsubscribe or clear a timer.$jl$,
  $jl$Covers purpose, timing, the three dependency-array cases, and cleanup — the parts people most often get wrong.$jl$,
  $jl$["Give examples of side effects such as data fetching.", "Explain empty array vs listed dependencies vs no array.", "Mention the cleanup function."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('react-keys', 'react', $jl$Frontend Developer$jl$, 'intermediate', 'technical',
  $jl$Why do lists in React need a key prop?$jl$,
  $jl$[{"id": "identify", "label": "Keys identify items between renders", "weight": 3, "keywords": ["identify", "identity", "track", "which item", "between renders"]}, {"id": "unique", "label": "Keys must be unique and stable", "weight": 3, "keywords": ["unique", "stable", "id", "database id"]}, {"id": "index", "label": "Avoid array index when order changes", "weight": 2, "keywords": ["index", "array index", "reorder", "order changes"]}, {"id": "performance", "label": "Efficient updates / avoiding bugs", "weight": 2, "keywords": ["reconciliation", "efficient", "performance", "bugs", "wrong state"]}]$jl$::jsonb,
  $jl$React uses the key prop to identify each list item between renders, so it can tell which items were added, removed or moved. Keys must be unique among siblings and stable — usually an id from the data. Using the array index as a key causes problems when items are reordered, inserted or deleted, because the index of an item changes and React may reuse the wrong component, which can show the wrong state in inputs. Good keys make reconciliation efficient and avoid these bugs.$jl$,
  $jl$Explains the purpose (identity during reconciliation), the rules (unique and stable), and the classic index pitfall.$jl$,
  $jl$["Say what React uses keys for.", "Explain why the array index is a risky key.", "Recommend using a stable id from the data."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('fe-responsive-design', 'react', $jl$Frontend Developer$jl$, 'beginner', 'technical',
  $jl$How do you make a website responsive?$jl$,
  $jl$[{"id": "fluid", "label": "Flexible layouts (flexbox / grid)", "weight": 3, "keywords": ["flexbox", "css grid", "grid", "flexible layout", "fluid layout", "percentages"]}, {"id": "media", "label": "Media queries / breakpoints", "weight": 3, "keywords": ["media queries", "media query", "breakpoints", "breakpoint"]}, {"id": "mobile", "label": "Mobile-first approach", "weight": 2, "keywords": ["mobile first", "small screens first", "mobile devices"]}, {"id": "images", "label": "Responsive images and viewport", "weight": 1, "keywords": ["responsive images", "max width", "srcset", "viewport meta", "viewport"]}, {"id": "test", "label": "Testing on devices", "weight": 1, "keywords": ["test", "devtools", "different devices", "screen sizes"]}]$jl$::jsonb,
  $jl$I start mobile first, designing for small screens and adding complexity for larger ones. I use flexible layouts with flexbox and CSS grid and relative units instead of fixed pixel widths. Media queries with a few breakpoints adjust the layout for tablets and desktops. Images use max-width: 100% or srcset, and the page includes the viewport meta tag. Finally I test on different screen sizes in browser devtools and on real devices.$jl$,
  $jl$A good answer names concrete techniques — flexible layouts, media queries, mobile-first, responsive images — and testing.$jl$,
  $jl$["Mention flexbox or grid.", "Mention media queries and breakpoints.", "Explain how you test on different screen sizes."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('fe-web-performance', 'react', $jl$Frontend Developer$jl$, 'advanced', 'technical',
  $jl$How would you improve the loading performance of a slow web page?$jl$,
  $jl$[{"id": "measure", "label": "Measuring first", "weight": 3, "keywords": ["measure", "lighthouse", "performance tab", "core web vitals", "profile"]}, {"id": "bundle", "label": "Smaller bundles / code splitting", "weight": 3, "keywords": ["code splitting", "lazy loading", "bundle size", "tree shaking", "minify"]}, {"id": "images", "label": "Optimising images", "weight": 2, "keywords": ["optimise images", "optimize images", "compress", "webp", "image size"]}, {"id": "cache", "label": "Caching and CDN", "weight": 2, "keywords": ["cache", "caching", "cdn", "content delivery network"]}, {"id": "requests", "label": "Fewer / faster network requests", "weight": 1, "keywords": ["fewer requests", "http requests", "preload", "defer", "deferring", "async scripts", "non critical scripts"]}]$jl$::jsonb,
  $jl$First I measure with Lighthouse or the browser performance tab to find the actual bottleneck instead of guessing. Common fixes are reducing JavaScript with code splitting and lazy loading so users only download what the current page needs; compressing and resizing images and using modern formats like WebP; caching static assets with long cache headers and serving them from a CDN; and deferring non-critical scripts. Then I measure again to confirm the improvement.$jl$,
  $jl$Shows a measure → fix → re-measure mindset and covers the biggest levers: JavaScript size, images, caching.$jl$,
  $jl$["Start by measuring with a tool such as Lighthouse.", "Mention code splitting or lazy loading.", "Include caching or a CDN."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('be-rest-api', 'backend', $jl$Backend Developer$jl$, 'beginner', 'technical',
  $jl$What is a REST API?$jl$,
  $jl$[{"id": "http", "label": "Uses HTTP", "weight": 2, "keywords": ["http", "over the web", "requests and responses"]}, {"id": "resources", "label": "Resources identified by URLs", "weight": 3, "keywords": ["resource", "endpoint", "url", "uri"]}, {"id": "methods", "label": "HTTP methods (GET, POST, PUT, DELETE)", "weight": 3, "keywords": ["get", "post", "put", "patch", "delete", "http methods", "verbs"]}, {"id": "stateless", "label": "Stateless", "weight": 2, "keywords": ["stateless", "no session state", "each request contains"]}, {"id": "json", "label": "Usually JSON responses / status codes", "weight": 1, "keywords": ["json", "status code", "200", "404"]}]$jl$::jsonb,
  $jl$A REST API is a way for applications to communicate over HTTP. Data is organised as resources, each identified by a URL such as /users/42. Clients use HTTP methods to act on resources: GET to read, POST to create, PUT or PATCH to update, and DELETE to remove. REST APIs are stateless — each request contains everything the server needs, so the server does not keep session state between requests. Responses are usually JSON with an HTTP status code like 200 for success or 404 for not found.$jl$,
  $jl$Defines REST through its main constraints: resources, HTTP methods, statelessness, and standard formats and status codes.$jl$,
  $jl$["Mention resources and URLs.", "List the main HTTP methods and what they do.", "Explain what stateless means."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('be-auth-vs-authz', 'backend', $jl$Backend Developer$jl$, 'beginner', 'technical',
  $jl$What is the difference between authentication and authorization?$jl$,
  $jl$[{"id": "authn", "label": "Authentication: who you are", "weight": 3, "keywords": ["authentication", "who you are", "verify identity", "log in", "login", "credentials"]}, {"id": "authz", "label": "Authorization: what you can do", "weight": 3, "keywords": ["authorization", "what you are allowed", "permissions", "access rights", "roles"]}, {"id": "order", "label": "Authentication comes first", "weight": 2, "keywords": ["first", "before", "then"]}, {"id": "example", "label": "An example", "weight": 2, "keywords": ["for example", "admin", "password", "token"]}]$jl$::jsonb,
  $jl$Authentication verifies who you are — for example, logging in with a password or a token proves your identity. Authorization decides what you are allowed to do once your identity is known, based on permissions or roles. Authentication comes first, then authorization. For example, any user can log in, but only users with the admin role are authorized to delete other accounts.$jl$,
  $jl$Clearly separates identity from permissions, states the order, and gives an example.$jl$,
  $jl$["Define authentication as verifying identity.", "Define authorization as checking permissions.", "Give a role-based example."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('be-http-status-codes', 'backend', $jl$Backend Developer$jl$, 'beginner', 'technical',
  $jl$Explain common HTTP status codes and when to use them.$jl$,
  $jl$[{"id": "2xx", "label": "2xx success (200, 201)", "weight": 3, "keywords": ["200", "201", "2xx", "success", "created"]}, {"id": "4xx", "label": "4xx client errors (400, 401, 403, 404)", "weight": 3, "keywords": ["400", "401", "403", "404", "4xx", "client error", "bad request", "unauthorized", "forbidden", "not found"]}, {"id": "5xx", "label": "5xx server errors (500)", "weight": 2, "keywords": ["500", "5xx", "server error", "internal server error", "503"]}, {"id": "3xx", "label": "3xx redirects", "weight": 1, "keywords": ["301", "302", "3xx", "redirect"]}]$jl$::jsonb,
  $jl$Status codes are grouped by their first digit. 2xx means success: 200 OK for a normal response, 201 Created after creating a resource. 3xx are redirects, like 301 for a permanent move. 4xx are client errors: 400 Bad Request for invalid input, 401 Unauthorized when the user is not authenticated, 403 Forbidden when they are authenticated but not allowed, and 404 Not Found. 5xx are server errors, such as 500 Internal Server Error when something unexpected fails on the server.$jl$,
  $jl$Covers each status class with the most important codes and the 401 versus 403 distinction.$jl$,
  $jl$["Group codes by their first digit.", "Explain the difference between 401 and 403.", "Mention 201 Created for new resources."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('be-sql-injection', 'backend', $jl$Backend Developer$jl$, 'intermediate', 'technical',
  $jl$What is SQL injection and how do you prevent it?$jl$,
  $jl$[{"id": "what", "label": "Malicious SQL in user input", "weight": 3, "keywords": ["malicious", "user input", "inject", "attacker", "untrusted input"]}, {"id": "param", "label": "Parameterized queries / prepared statements", "weight": 3, "keywords": ["parameterized", "parameterised", "prepared statement", "placeholders", "bind parameters"]}, {"id": "orm", "label": "ORMs / query builders", "weight": 1, "keywords": ["orm", "query builder"]}, {"id": "validate", "label": "Input validation", "weight": 1, "keywords": ["validate", "validation", "sanitize", "sanitise", "whitelist", "allowlist"]}, {"id": "privilege", "label": "Least privilege", "weight": 2, "keywords": ["least privilege", "limited permissions", "database user permissions"]}]$jl$::jsonb,
  $jl$SQL injection is an attack where malicious SQL is placed into user input, so that when the application builds a query by concatenating strings, the attacker changes what the query does — for example reading or deleting data. The main prevention is to use parameterized queries (prepared statements), where user input is passed separately from the SQL and is never treated as code. ORMs and query builders do this automatically. You should also validate input and give the database user the least privilege it needs, so even a successful attack is limited.$jl$,
  $jl$Defines the attack, gives the primary fix (parameterized queries), and adds defence-in-depth measures.$jl$,
  $jl$["Explain that the problem comes from concatenating user input into SQL.", "Name parameterized queries as the main defence.", "Add a second layer such as least privilege."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('be-caching', 'backend', $jl$Backend Developer$jl$, 'advanced', 'technical',
  $jl$When and how would you use caching in a backend system?$jl$,
  $jl$[{"id": "why", "label": "Reducing load / latency", "weight": 3, "keywords": ["reduce load", "faster", "latency", "performance", "expensive queries"]}, {"id": "where", "label": "Where to cache (Redis, CDN, memory)", "weight": 2, "keywords": ["redis", "memcached", "cdn", "in memory", "http cache"]}, {"id": "invalidate", "label": "Invalidation and TTL", "weight": 3, "keywords": ["invalidation", "invalidate", "ttl", "time to live", "expire", "stale"]}, {"id": "when", "label": "Good candidates: read-heavy, rarely changing", "weight": 2, "keywords": ["read heavy", "read heavily", "frequently read", "rarely change", "changes rarely", "does not change often"]}, {"id": "consistency", "label": "Consistency trade-offs", "weight": 1, "keywords": ["consistency", "trade off", "out of date"]}]$jl$::jsonb,
  $jl$Caching stores the results of expensive work so repeated requests are faster and the database has less load. It suits data that is read heavily but changes rarely, like product catalogues or configuration. I would use an in-memory store such as Redis for shared application data, HTTP cache headers or a CDN for static and public responses. The hard part is invalidation: I set a sensible TTL so entries expire, and clear or update the cache when the underlying data changes. There is always a consistency trade-off — users may briefly see slightly stale data — so I avoid caching data that must always be exact, like account balances.$jl$,
  $jl$Shows judgement about when caching helps, the tools, and especially invalidation and consistency trade-offs.$jl$,
  $jl$["Explain which data is a good candidate for caching.", "Name a tool such as Redis or a CDN.", "Discuss invalidation or TTL — the hardest part."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('sql-primary-foreign-key', 'sql', $jl$Database Developer$jl$, 'beginner', 'technical',
  $jl$What is the difference between a primary key and a foreign key?$jl$,
  $jl$[{"id": "pk", "label": "Primary key uniquely identifies a row", "weight": 3, "keywords": ["primary key", "uniquely identifies", "unique identifier", "unique and not null"]}, {"id": "fk", "label": "Foreign key references another table", "weight": 3, "keywords": ["foreign key", "references", "refers to", "another table", "relationship"]}, {"id": "integrity", "label": "Referential integrity", "weight": 2, "keywords": ["referential integrity", "data integrity", "prevents orphan", "must exist"]}, {"id": "example", "label": "An example", "weight": 2, "keywords": ["for example", "customer id", "user id", "orders table"]}]$jl$::jsonb,
  $jl$A primary key uniquely identifies each row in a table; it must be unique and not null, for example customer_id in a customers table. A foreign key is a column that references the primary key of another table, creating a relationship — for example, orders.customer_id refers to customers.customer_id. Foreign keys enforce referential integrity: the database will not allow an order for a customer who does not exist.$jl$,
  $jl$Defines both keys, explains how they relate, and mentions referential integrity with an example.$jl$,
  $jl$["Say that a primary key is unique and not null.", "Explain that a foreign key references another table.", "Mention referential integrity."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('sql-joins', 'sql', $jl$Database Developer$jl$, 'intermediate', 'technical',
  $jl$Explain INNER JOIN, LEFT JOIN and RIGHT JOIN.$jl$,
  $jl$[{"id": "inner", "label": "INNER JOIN returns matching rows only", "weight": 3, "keywords": ["inner join", "only matching", "both tables", "matching rows"]}, {"id": "left", "label": "LEFT JOIN keeps all rows from the left table", "weight": 3, "keywords": ["left join", "all rows from the left", "left table", "left outer join"]}, {"id": "null", "label": "Non-matching columns become NULL", "weight": 2, "keywords": ["null", "nulls", "no match"]}, {"id": "right", "label": "RIGHT JOIN is the mirror of LEFT", "weight": 2, "keywords": ["right join", "right table", "all rows from the right", "opposite"]}]$jl$::jsonb,
  $jl$An INNER JOIN returns only rows that have a match in both tables. A LEFT JOIN returns all rows from the left table plus matching rows from the right table; where there is no match, the right table’s columns are NULL. A RIGHT JOIN is the opposite: all rows from the right table and matches from the left. For example, customers LEFT JOIN orders lists every customer, including those with no orders, whose order columns are NULL.$jl$,
  $jl$Explains each join type, what happens to non-matching rows, and gives an example.$jl$,
  $jl$["Explain what happens to rows without a match.", "Mention NULLs in LEFT JOIN results.", "Give a simple customers/orders example."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('sql-index', 'sql', $jl$Database Developer$jl$, 'intermediate', 'technical',
  $jl$What is a database index and what are its trade-offs?$jl$,
  $jl$[{"id": "speed", "label": "Speeds up reads / lookups", "weight": 3, "keywords": ["faster", "speed up", "lookup", "search", "avoid full table scan", "full scan"]}, {"id": "structure", "label": "A data structure like a B-tree", "weight": 2, "keywords": ["b tree", "btree", "data structure", "sorted", "like a book index"]}, {"id": "writes", "label": "Slows down writes", "weight": 3, "keywords": ["slower writes", "insert", "update", "write performance", "overhead"]}, {"id": "space", "label": "Uses extra storage", "weight": 1, "keywords": ["storage", "disk space", "memory"]}, {"id": "choose", "label": "Index columns used in WHERE / JOIN", "weight": 1, "keywords": ["where clause", "join", "frequently queried", "filter"]}]$jl$::jsonb,
  $jl$An index is a separate data structure, usually a B-tree, that lets the database find rows quickly without a full table scan — like the index at the back of a book. It makes lookups, filters and joins much faster on the indexed columns. The trade-offs are that every insert, update and delete must also update the index, so writes become slower, and indexes use extra storage. So you index columns that are frequently used in WHERE clauses and joins, not every column.$jl$,
  $jl$Covers what an index is, why it helps, and the costs that make indexing a deliberate choice.$jl$,
  $jl$["Explain how an index avoids a full table scan.", "Mention that writes become slower.", "Say which columns are good candidates."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('sql-normalization', 'sql', $jl$Database Developer$jl$, 'advanced', 'technical',
  $jl$What is database normalization? Why might you denormalize?$jl$,
  $jl$[{"id": "redundancy", "label": "Reducing redundancy / duplication", "weight": 3, "keywords": ["redundancy", "duplicate data", "duplication", "repeated data"]}, {"id": "forms", "label": "Normal forms (1NF, 2NF, 3NF)", "weight": 2, "keywords": ["normal form", "1nf", "2nf", "3nf", "first normal form", "third normal form"]}, {"id": "anomalies", "label": "Avoiding update anomalies", "weight": 2, "keywords": ["anomalies", "update anomaly", "inconsistent", "integrity"]}, {"id": "denormalize", "label": "Denormalizing for read performance", "weight": 3, "keywords": ["denormalize", "denormalise", "denormalization", "read performance", "fewer joins", "reporting"]}]$jl$::jsonb,
  $jl$Normalization is organising tables to reduce redundancy, so each fact is stored in one place. It follows normal forms: 1NF removes repeating groups, 2NF and 3NF remove columns that depend on only part of a key or on other non-key columns. This avoids update anomalies, where changing data in one place leaves inconsistent copies elsewhere. You might denormalize — deliberately store some duplicated data — to improve read performance, for example in reporting tables or dashboards where avoiding many joins matters more than storage, accepting extra work to keep copies in sync.$jl$,
  $jl$Explains the goal, the normal forms, the anomalies prevented, and the read-performance reason to denormalize.$jl$,
  $jl$["Say that the goal is reducing redundancy.", "Name at least the third normal form.", "Explain when denormalizing makes sense."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('sql-group-by-having', 'sql', $jl$Database Developer$jl$, 'intermediate', 'technical',
  $jl$What is the difference between WHERE and HAVING in SQL?$jl$,
  $jl$[{"id": "where", "label": "WHERE filters rows before grouping", "weight": 3, "keywords": ["where", "before grouping", "individual rows", "filters rows"]}, {"id": "having", "label": "HAVING filters groups after aggregation", "weight": 3, "keywords": ["having", "after grouping", "after aggregation", "filters groups"]}, {"id": "groupby", "label": "Used with GROUP BY", "weight": 2, "keywords": ["group by", "grouping"]}, {"id": "aggregate", "label": "Aggregates like COUNT/SUM in HAVING", "weight": 2, "keywords": ["count", "sum", "avg", "aggregate"]}]$jl$::jsonb,
  $jl$WHERE filters individual rows before any grouping happens, so it cannot use aggregate results. HAVING filters groups after GROUP BY and aggregation, so it can use aggregates like COUNT or SUM. For example: SELECT customer_id, COUNT(*) FROM orders WHERE status = 'paid' GROUP BY customer_id HAVING COUNT(*) > 5 first keeps only paid orders, groups them by customer, then keeps customers with more than five.$jl$,
  $jl$Shows the order of evaluation and that only HAVING can filter on aggregates, with an example using both.$jl$,
  $jl$["Explain when each filter runs relative to GROUP BY.", "Mention aggregate functions in HAVING.", "Give one query that uses both."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('py-list-vs-tuple', 'python', $jl$Python Developer$jl$, 'beginner', 'technical',
  $jl$What is the difference between a list and a tuple in Python?$jl$,
  $jl$[{"id": "mutable", "label": "Lists are mutable, tuples immutable", "weight": 3, "keywords": ["mutable", "immutable", "cannot be changed", "can be changed"]}, {"id": "syntax", "label": "Square brackets vs parentheses", "weight": 2, "keywords": ["square brackets", "parentheses", "round brackets"]}, {"id": "use", "label": "Typical use cases", "weight": 2, "keywords": ["fixed", "records", "coordinates", "collection that changes"]}, {"id": "hashable", "label": "Tuples can be dictionary keys", "weight": 2, "keywords": ["hashable", "dictionary key", "dict key", "set"]}]$jl$::jsonb,
  $jl$A list is mutable — you can add, remove or change items — and is written with square brackets, like [1, 2, 3]. A tuple is immutable — once created it cannot be changed — and is written with parentheses, like (1, 2, 3). Lists suit collections that change, such as items in a cart; tuples suit fixed records like coordinates (x, y). Because tuples are immutable, they are hashable when their contents are, so they can be used as dictionary keys or stored in sets, which lists cannot.$jl$,
  $jl$Covers mutability, syntax, use cases, and the hashability consequence.$jl$,
  $jl$["Lead with mutable versus immutable.", "Give a typical use for each.", "Mention that tuples can be dictionary keys."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('py-pandas-missing', 'python', $jl$Data Analyst$jl$, 'intermediate', 'technical',
  $jl$How do you handle missing data in a pandas DataFrame?$jl$,
  $jl$[{"id": "detect", "label": "Detecting missing values", "weight": 3, "keywords": ["isnull", "isna", "detect", "count missing", "info"]}, {"id": "drop", "label": "Dropping rows or columns", "weight": 2, "keywords": ["dropna", "drop rows", "remove rows", "drop columns"]}, {"id": "fill", "label": "Filling / imputing values", "weight": 3, "keywords": ["fillna", "impute", "imputation", "mean", "median", "fill"]}, {"id": "context", "label": "Choosing based on context", "weight": 2, "keywords": ["depends", "context", "why it is missing", "business", "bias"]}]$jl$::jsonb,
  $jl$First I detect missing values with df.isna().sum() to see how many are missing in each column. Then I decide based on context and why the data is missing. If only a few rows are affected, I may drop them with dropna. If a column is mostly empty, I might drop the column. Otherwise I fill or impute values with fillna — for example the median for skewed numeric data, the most frequent value for categories, or forward-fill for time series. I document the choice because it can introduce bias.$jl$,
  $jl$A good answer detects first, then chooses between dropping and imputing based on context, and notes the risk of bias.$jl$,
  $jl$["Start with how you detect missing values.", "Compare dropping versus filling.", "Explain that the choice depends on why data is missing."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('py-list-comprehension', 'python', $jl$Python Developer$jl$, 'beginner', 'technical',
  $jl$What is a list comprehension in Python? Give an example.$jl$,
  $jl$[{"id": "concise", "label": "Concise way to create lists", "weight": 3, "keywords": ["concise", "short way", "one line", "create a list", "new list"]}, {"id": "syntax", "label": "Expression + for clause", "weight": 2, "keywords": ["for", "in", "expression", "square brackets"]}, {"id": "filter", "label": "Optional if condition", "weight": 2, "keywords": ["if", "condition", "filter"]}, {"id": "example", "label": "A concrete example", "weight": 3, "keywords": ["x * x", "x**2", "squares", "for x in", "example"]}]$jl$::jsonb,
  $jl$A list comprehension is a concise way to create a new list from an iterable in one line. The syntax is [expression for item in iterable if condition]. For example, squares = [x * x for x in range(10) if x % 2 == 0] creates the squares of the even numbers from 0 to 8. It is usually more readable and faster than a for loop with append, but very complex comprehensions should be written as normal loops for clarity.$jl$,
  $jl$Defines the concept, shows the syntax including an optional filter, gives a working example, and notes readability limits.$jl$,
  $jl$["Show the general syntax.", "Include an example with a condition.", "Mention when a normal loop is clearer."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('data-mean-median', 'python', $jl$Data Analyst$jl$, 'beginner', 'technical',
  $jl$When would you use the median instead of the mean?$jl$,
  $jl$[{"id": "outliers", "label": "Median is robust to outliers", "weight": 3, "keywords": ["outlier", "outliers", "extreme values", "robust"]}, {"id": "skewed", "label": "Skewed distributions", "weight": 3, "keywords": ["skewed", "skew", "not symmetric", "long tail"]}, {"id": "example", "label": "Example such as income or house prices", "weight": 2, "keywords": ["income", "salary", "salaries", "house prices", "example"]}, {"id": "define", "label": "Definitions of mean and median", "weight": 2, "keywords": ["average", "middle value", "sum divided"]}]$jl$::jsonb,
  $jl$The mean is the sum divided by the count, while the median is the middle value when data is sorted. I use the median when the data is skewed or has outliers, because extreme values pull the mean but barely affect the median. For example, with salaries, a few very high earners can make the mean salary misleadingly high, so the median better represents a typical employee.$jl$,
  $jl$Defines both, explains robustness to outliers and skew, and gives a realistic example.$jl$,
  $jl$["Define mean and median briefly.", "Explain the effect of outliers.", "Use a real-world example such as salaries."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('data-analysis-process', 'python', $jl$Data Analyst$jl$, 'intermediate', 'behavioral',
  $jl$Walk me through your process for a typical data analysis project.$jl$,
  $jl$[{"id": "question", "label": "Defining the business question", "weight": 3, "keywords": ["business question", "objective", "define the problem", "stakeholders", "goal"]}, {"id": "collect", "label": "Collecting and cleaning data", "weight": 3, "keywords": ["collect", "clean", "cleaning", "missing values", "data quality"]}, {"id": "explore", "label": "Exploring and analysing", "weight": 2, "keywords": ["explore", "exploratory", "eda", "analyse", "analyze", "patterns"]}, {"id": "visualize", "label": "Visualizing and communicating results", "weight": 2, "keywords": ["visualize", "visualise", "dashboard", "chart", "present", "insights", "recommendation"]}]$jl$::jsonb,
  $jl$I start by defining the business question with stakeholders, so I know what decision the analysis should support. Then I collect the data and clean it — handling missing values, duplicates and inconsistent formats, and checking data quality. Next I explore it with summary statistics and charts to find patterns, and run the specific analysis needed. Finally I visualize the results in clear charts or a dashboard and present insights with a concrete recommendation, including any limitations.$jl$,
  $jl$Shows an end-to-end process starting from the business question and ending in an actionable recommendation.$jl$,
  $jl$["Start from the business question, not the data.", "Mention data cleaning explicitly.", "Finish with how you communicate insights."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('mkt-campaign-success', 'marketing', $jl$Marketing Executive$jl$, 'intermediate', 'technical',
  $jl$How do you measure the success of a marketing campaign?$jl$,
  $jl$[{"id": "goals", "label": "Clear goals set in advance", "weight": 3, "keywords": ["goal", "objective", "target", "smart", "before the campaign"]}, {"id": "kpis", "label": "KPIs (conversions, CTR, CPA, ROI)", "weight": 3, "keywords": ["kpi", "conversion", "click through rate", "ctr", "cost per acquisition", "roi", "return on investment", "engagement"]}, {"id": "tools", "label": "Tracking tools", "weight": 2, "keywords": ["google analytics", "analytics", "utm", "tracking", "crm"]}, {"id": "improve", "label": "Learning and optimising", "weight": 2, "keywords": ["optimise", "optimize", "a b test", "ab test", "improve", "adjust"]}]$jl$::jsonb,
  $jl$I start by setting clear goals before the campaign — for example, 200 sign-ups in a month at a cost of under 100 taka each. Then I choose KPIs that match the goal: conversions, click-through rate, cost per acquisition and return on investment, plus engagement for awareness campaigns. I track them with Google Analytics, UTM links and the CRM. During and after the campaign I compare results to the targets, run A/B tests on ads or landing pages, and optimise based on what works.$jl$,
  $jl$Success is measured against goals set beforehand, using KPIs that match the goal, tracked with proper tools, and followed by optimisation.$jl$,
  $jl$["Mention setting the goal before launching.", "Name specific KPIs such as conversion rate or ROI.", "Explain how results lead to improvements."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('mkt-target-audience', 'marketing', $jl$Marketing Executive$jl$, 'beginner', 'technical',
  $jl$How would you identify the target audience for a new product?$jl$,
  $jl$[{"id": "research", "label": "Market research", "weight": 3, "keywords": ["market research", "survey", "interviews", "research"]}, {"id": "segments", "label": "Segmentation (demographics, behaviour)", "weight": 3, "keywords": ["segment", "demographic", "age", "location", "behaviour", "behavior", "interests"]}, {"id": "persona", "label": "Buyer personas", "weight": 2, "keywords": ["persona", "buyer persona", "ideal customer"]}, {"id": "data", "label": "Using data and competitors", "weight": 2, "keywords": ["competitor", "analytics", "data", "existing customers", "test"]}]$jl$::jsonb,
  $jl$I begin with market research — surveys, short interviews and looking at what problem the product solves. Then I segment potential customers by demographics such as age and location, and by behaviour and interests. From that I build two or three buyer personas describing the ideal customer’s needs and where they spend time online. I also study competitors’ customers and existing data, and test messages with small ads to see which segment responds best.$jl$,
  $jl$Combines research, segmentation, personas, and data-driven testing.$jl$,
  $jl$["Mention research methods such as surveys.", "Describe segmentation criteria.", "Explain how you validate with data or tests."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('sales-objection', 'marketing', $jl$Sales Executive$jl$, 'intermediate', 'behavioral',
  $jl$A customer says your product is too expensive. How do you respond?$jl$,
  $jl$[{"id": "listen", "label": "Listening and asking questions", "weight": 3, "keywords": ["listen", "ask questions", "understand", "compared to what", "budget"]}, {"id": "value", "label": "Focusing on value and benefits", "weight": 3, "keywords": ["value", "benefits", "return on investment", "roi", "save", "long term"]}, {"id": "empathy", "label": "Acknowledging the concern", "weight": 2, "keywords": ["understand", "acknowledge", "fair concern", "i hear you"]}, {"id": "options", "label": "Offering options", "weight": 2, "keywords": ["options", "package", "payment plan", "trial", "discount", "alternative"]}]$jl$::jsonb,
  $jl$First I acknowledge the concern — price is a fair consideration — and ask questions to understand it: is it over their budget, or are they comparing with a cheaper alternative? Then I focus on value rather than price, showing the benefits that matter to them, for example how the product saves staff time and pays for itself within a few months. If budget is genuinely the issue, I offer options such as a smaller package, a payment plan or a trial.$jl$,
  $jl$Good salespeople acknowledge, investigate, reframe around value, and offer options instead of immediately discounting.$jl$,
  $jl$["Ask questions to understand the objection first.", "Talk about value and return on investment.", "Offer alternatives before discounting."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('cs-good-service', 'marketing', $jl$Customer Service Representative$jl$, 'beginner', 'hr',
  $jl$What does excellent customer service mean to you?$jl$,
  $jl$[{"id": "needs", "label": "Understanding customer needs", "weight": 3, "keywords": ["understand", "needs", "listen", "customer needs"]}, {"id": "fast", "label": "Fast, effective solutions", "weight": 2, "keywords": ["quick", "quickly", "fast", "promptly", "resolve", "solve", "solving"]}, {"id": "respect", "label": "Respect and empathy", "weight": 2, "keywords": ["respect", "empathy", "friendly", "polite", "patient"]}, {"id": "beyond", "label": "Going beyond / follow-up", "weight": 2, "keywords": ["follow up", "go beyond", "extra mile", "exceed", "loyal"]}]$jl$::jsonb,
  $jl$Excellent customer service means truly understanding what the customer needs and solving their problem quickly and effectively. It also means treating every customer with respect and empathy, even when they are upset. And it means following up — checking that the solution worked — and occasionally going beyond expectations, which turns customers into loyal ones.$jl$,
  $jl$Covers understanding needs, effective resolution, respectful tone, and follow-up.$jl$,
  $jl$["Mention listening to understand the customer’s real need.", "Include speed and actually solving the problem.", "Add follow-up or going beyond expectations."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('cs-cant-solve', 'marketing', $jl$Customer Service Representative$jl$, 'intermediate', 'behavioral',
  $jl$What would you do if you could not solve a customer’s problem yourself?$jl$,
  $jl$[{"id": "honest", "label": "Being honest and transparent", "weight": 3, "keywords": ["honest", "transparent", "explain", "tell the customer"]}, {"id": "escalate", "label": "Escalating to the right person", "weight": 3, "keywords": ["escalate", "supervisor", "manager", "specialist", "right team", "colleague"]}, {"id": "ownership", "label": "Keeping ownership and following up", "weight": 2, "keywords": ["follow up", "ownership", "keep them updated", "update the customer"]}, {"id": "timeline", "label": "Setting expectations / timeline", "weight": 2, "keywords": ["timeline", "expectations", "when they will hear", "within"]}]$jl$::jsonb,
  $jl$I would be honest with the customer that I cannot solve it myself, rather than guessing. I would then escalate to the right person — a supervisor or specialist team — with a clear summary so the customer does not have to repeat everything. I would set expectations about when they will hear back, take ownership by following up, and keep them updated until the problem is resolved.$jl$,
  $jl$Shows honesty, correct escalation, managing expectations, and ownership until resolution.$jl$,
  $jl$["Be honest instead of guessing.", "Explain who you escalate to and how.", "Mention following up until it is resolved."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('grad-no-experience', 'graduate', null, 'beginner', 'hr',
  $jl$You do not have work experience. Why should we consider you?$jl$,
  $jl$[{"id": "projects", "label": "Projects, internships or coursework", "weight": 3, "keywords": ["project", "internship", "coursework", "thesis", "volunteer", "part time"]}, {"id": "skills", "label": "Transferable skills", "weight": 3, "keywords": ["transferable", "skills", "teamwork", "communication", "problem solving"]}, {"id": "learn", "label": "Eagerness and ability to learn", "weight": 2, "keywords": ["learn quickly", "eager", "motivated", "fast learner", "willing to learn"]}, {"id": "value", "label": "Value you can add", "weight": 2, "keywords": ["contribute", "add value", "fresh perspective", "energy", "up to date"]}]$jl$::jsonb,
  $jl$Although I do not have full-time experience, I have built relevant skills through projects and an internship. In my final-year project I led a team of four to build a web app for a local NGO, and during a two-month internship I fixed real bugs in production code. Those taught me transferable skills like teamwork, communication and problem solving. I learn quickly — I taught myself React in a month for that project — and I can bring up-to-date knowledge and a fresh perspective to your team.$jl$,
  $jl$Graduates should replace "experience" with evidence: projects, internships, transferable skills, and proof of learning ability.$jl$,
  $jl$["Use projects or internships as your experience.", "Name transferable skills with examples.", "Give proof that you learn quickly."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('grad-final-year-project', 'graduate', null, 'beginner', 'behavioral',
  $jl$Tell me about your final-year project.$jl$,
  $jl$[{"id": "problem", "label": "The problem it solved", "weight": 3, "keywords": ["problem", "purpose", "aimed to", "goal", "solve", "to help", "double booked"]}, {"id": "role", "label": "Your specific role", "weight": 3, "keywords": ["my role", "i was responsible", "i built", "i designed", "i led"]}, {"id": "tech", "label": "Tools or methods used", "weight": 2, "keywords": ["technology", "tools", "method", "used", "built with", "built it with", "framework", "react native", "node js", "postgresql"]}, {"id": "result", "label": "Results and learning", "weight": 2, "keywords": ["result", "learned", "grade", "feedback", "challenge", "outcome"]}]$jl$::jsonb,
  $jl$My final-year project was a mobile app to help students find shared study rooms on campus, because booking was done on paper and rooms were often double-booked. I was responsible for the backend and database design. We built it with React Native, Node.js and PostgreSQL. The biggest challenge was handling two people booking at the same time, which I solved with database constraints. We tested it with 50 students, received an A, and I learned a lot about designing for real users.$jl$,
  $jl$A strong project answer explains the problem, your personal role, the tools, a challenge, and the outcome.$jl$,
  $jl$["Start with the problem the project solved.", "Make your personal contribution clear.", "Mention one challenge and how you solved it."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('grad-why-leave-field', 'graduate', null, 'intermediate', 'hr',
  $jl$Your degree is in a different field. Why are you applying for this role?$jl$,
  $jl$[{"id": "motivation", "label": "Genuine motivation for the new field", "weight": 3, "keywords": ["passion", "interested", "motivated", "discovered", "enjoy"]}, {"id": "steps", "label": "Steps taken to learn it", "weight": 3, "keywords": ["course", "certification", "self taught", "online", "bootcamp", "projects"]}, {"id": "transfer", "label": "Skills transferred from the degree", "weight": 2, "keywords": ["transferable", "analytical", "my degree taught", "background helps", "research"]}, {"id": "commitment", "label": "Commitment to the role", "weight": 2, "keywords": ["committed", "long term", "career", "serious"]}]$jl$::jsonb,
  $jl$I studied economics, but during a statistics module I discovered I enjoyed working with data far more than theory. Since then I have completed an online data analysis certification and built three projects analysing public datasets. My degree gave me transferable analytical and research skills, so I understand the business side of the numbers. This is not a short experiment — I am committed to building a long-term career in data analysis.$jl$,
  $jl$Shows authentic motivation, concrete steps already taken, transferable skills, and long-term commitment.$jl$,
  $jl$["Explain what made you interested in this field.", "List concrete learning steps you have taken.", "Show how your degree still helps."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('grad-learn-new-skill', 'graduate', null, 'beginner', 'behavioral',
  $jl$Describe a time you had to learn something new quickly.$jl$,
  $jl$[{"id": "situation", "label": "Why you needed to learn it", "weight": 2, "keywords": ["needed to", "had to", "deadline", "situation", "assigned", "was asked", "needed in"]}, {"id": "method", "label": "How you learned", "weight": 3, "keywords": ["tutorial", "documentation", "course", "practice", "asked", "mentor", "youtube"]}, {"id": "apply", "label": "Applying it in practice", "weight": 3, "keywords": ["applied", "used it", "built", "implemented", "practice project"]}, {"id": "result", "label": "The result", "weight": 2, "keywords": ["result", "completed", "delivered", "successful", "on time"]}]$jl$::jsonb,
  $jl$In my internship I was asked to create a sales dashboard in Power BI, which I had never used, and it was needed in one week. I followed the official documentation and a short online course in the evenings, and asked a colleague to review my first version. I applied it straight away by building the real dashboard step by step instead of only watching tutorials. I delivered it on time, and the team still uses it for weekly meetings.$jl$,
  $jl$Demonstrates a practical learning method and proves it worked with a concrete result.$jl$,
  $jl$["Explain why you had to learn it quickly.", "Describe how you learned, not just that you did.", "Finish with a measurable result."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

insert into public.interview_questions (slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active)
values ('grad-handle-routine', 'graduate', null, 'beginner', 'hr',
  $jl$Entry-level roles include repetitive tasks. How do you feel about that?$jl$,
  $jl$[{"id": "accept", "label": "Accepting it as part of learning", "weight": 3, "keywords": ["part of learning", "important", "foundation", "understand", "happy to"]}, {"id": "quality", "label": "Doing it accurately", "weight": 2, "keywords": ["accurate", "attention to detail", "quality", "careful"]}, {"id": "improve", "label": "Looking for ways to improve or automate", "weight": 3, "keywords": ["improve", "automate", "efficient", "template", "faster"]}, {"id": "growth", "label": "Earning more responsibility", "weight": 2, "keywords": ["responsibility", "trust", "grow", "progress"]}]$jl$::jsonb,
  $jl$I am happy to do repetitive tasks because they are an important foundation — they teach me how the business actually works. I focus on doing them accurately, with attention to detail, because small errors in routine work can cause bigger problems later. I also look for ways to make them more efficient, for example creating a template or automating a step with a spreadsheet formula. Doing routine work well is how I earn trust and more responsibility over time.$jl$,
  $jl$A mature answer accepts routine work, commits to quality, shows initiative to improve it, and links it to growth.$jl$,
  $jl$["Show a positive attitude without sounding fake.", "Mention accuracy and attention to detail.", "Give an example of making a routine task more efficient."]$jl$::jsonb,
  true)
on conflict (slug) do nothing;

commit;

-- Check: select category, count(*) from public.interview_questions group by 1 order by 1;