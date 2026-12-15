export type Theme = {
  id: string;
  title: string;
  questions: [string, string, string, string];
};
export const themes: Theme[] = [
  {
    id: "campus",
    title: "Campus life",
    questions: [
      "Where do you spend most of your time on campus, and what do you do there?",
      "Would you prefer to live on campus or off campus? Why?",
      "How does the layout of a campus affect the way students meet each other?",
      "If your university had money for one new student facility, what would you recommend and why?",
    ],
  },
  {
    id: "research",
    title: "Research and labs",
    questions: [
      "Tell me about a research project or experiment you found interesting.",
      "Do you prefer working on a research question alone or with a partner? Why?",
      "How would you check whether an unexpected result was reliable?",
      "Imagine a new lab member is afraid to ask questions. What advice would you give them?",
    ],
  },
  {
    id: "teaching",
    title: "Teaching and TA work",
    questions: [
      "Tell me about a time you helped someone understand a difficult idea.",
      "Do you learn more from written feedback or a conversation with a teacher? Why?",
      "How would you lead a discussion when only a few students usually speak?",
      "If a student told you their grade was unfair, how would you respond as a teaching assistant?",
    ],
  },
  {
    id: "study",
    title: "Study habits",
    questions: [
      "Walk me through your last study session.",
      "Do you prefer short daily study sessions or longer sessions on weekends? Why?",
      "How do you decide which material to review before an exam?",
      "What would you suggest to a friend who studies for hours but forgets most of the material?",
    ],
  },
  {
    id: "technology",
    title: "Technology and AI",
    questions: [
      "Tell me about a digital tool you used recently.",
      "Would you rather get feedback from an AI tutor or a classmate? Why?",
      "How can students check whether an AI-generated explanation is accurate?",
      "If you were designing a course, what rules would you set for using AI and why?",
    ],
  },
  {
    id: "games",
    title: "Games and media",
    questions: [
      "Tell me about a game, movie, or show that stayed with you.",
      "Do you prefer to play games alone or with other people? Why?",
      "How can music change the way someone experiences a scene in a game or film?",
      "If you could adapt a favorite story into a game, what would you let the player decide and why?",
    ],
  },
  {
    id: "careers",
    title: "Careers",
    questions: [
      "What kind of work interested you when you were younger?",
      "Would you choose a higher salary or more opportunities to learn? Why?",
      "How would you prepare for an interview in a field that is new to you?",
      "What advice would you give someone choosing between a stable job and starting a business?",
    ],
  },
  {
    id: "travel",
    title: "City life and travel",
    questions: [
      "Tell me about a neighborhood you know well.",
      "When visiting a city, do you prefer a detailed plan or a flexible schedule? Why?",
      "How does public transportation affect daily life in a city you know?",
      "If a friend had just one day in your city, where would you take them and why?",
    ],
  },
  {
    id: "teamwork",
    title: "Teamwork",
    questions: [
      "Tell me about a recent team project and your role in it.",
      "Do you prefer a team with a clear leader or one that shares decisions? Why?",
      "How do you divide work among people with different strengths?",
      "Imagine two teammates disagree a day before a deadline. How would you help them move forward?",
    ],
  },
  {
    id: "science",
    title: "Explaining science",
    questions: [
      "Tell me about a scientific idea you recently learned.",
      "Do you prefer to learn science through demonstrations or everyday examples? Why?",
      "How would you explain gravity to a child using something in the room?",
      "If a friend shared a misleading science headline, how would you explain the problem without making them feel embarrassed?",
    ],
  },
];
export const findTheme = (id: string) => themes.find((t) => t.id === id);
