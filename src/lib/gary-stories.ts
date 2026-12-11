export type GaryStory = {
  id: string;
  number: string;
  title: string;
  nickname: string;
  category: string;
  dates: string;
  address: string;
  // Percentages on the illustration, not geographic coordinates.
  position: { x: number; y: number };
  preview: string;
  introduction: string;
  sections: { heading: string; paragraphs: string[] }[];
  sources: { publication: string; title: string; url: string }[];
};

export const garyStories: GaryStory[] = [
  {
    id: "ammons-house",
    number: "01",
    title: "The Ammons family haunting",
    nickname: "The Demon House",
    category: "Reported haunting",
    dates: "2011–2012",
    address: "3860 Carolina Street",
    position: { x: 56.5, y: 90 },
    preview:
      "A family’s account of strange events on Carolina Street put a Gary home in the national spotlight.",
    introduction:
      'The Ammons family haunting, also known as the "Demon House," involved alleged demonic possession and paranormal activity at 3860 Carolina Street in Gary, Indiana, in 2011–2012.',
    sections: [
      {
        heading: "It began on Carolina Street",
        paragraphs: [
          "Latoya Ammons and her family moved into the rental house in late 2011. They described swarms of flies in winter, unexplained footsteps, and frightening experiences they believed were supernatural. As the months passed, the family said the disturbances became more intense.",
        ],
      },
      {
        heading: "A story with different accounts",
        paragraphs: [
          "Police, medical staff, and child-services workers became involved. A priest performed exorcisms on Ammons in 2012. Some witnesses interpreted the events as paranormal; other professionals offered different explanations. The case drew national attention after The Indianapolis Star reported on it in 2014.",
          "The investigations and the family’s account are part of the record. They do not establish that a haunting or possession occurred. Skeptical investigator Joe Nickell challenged the paranormal interpretation in his own reporting.",
        ],
      },
      {
        heading: "After the headlines",
        paragraphs: [
          "The house later became the subject of Zak Bagans’ documentary Demon House and was demolished in 2016. Its place in Gary’s folklore outlasted the building itself.",
        ],
      },
    ],
    sources: [
      {
        publication: "TIME",
        title: "The real story behind The Deliverance",
        url: "https://time.com/7015254/the-deliverance-true-story-netflix/",
      },
      {
        publication: "Skeptical Inquirer",
        title: "The ‘200 Demons’ House: A Skeptical Demonologist’s Report",
        url: "https://skepticalinquirer.org/2014/05/the-200-demons-house-a-skeptical-demonologists-report/",
      },
    ],
  },
  {
    id: "city-methodist-church",
    number: "02",
    title: "City Methodist Church",
    nickname: "City Methodist Church",
    category: "History & folklore",
    dates: "1926–1975",
    address: "577 Washington Street",
    position: { x: 44.5, y: 57.5 },
    preview:
      "A church built for a bustling steel city became an eerie landmark with a story much bigger than its empty sanctuary.",
    introduction:
      "At Sixth Avenue and Washington Street, City Methodist Church was built for more than Sunday mornings. Opened in 1926, the complex brought worship, music, theater, and recreation under one roof. What became an eerie landmark began as an ambitious idea about life in a growing steel city.",
    sections: [
      {
        heading: "Built for the whole week",
        paragraphs: [
          "Reverend William Grant Seaman envisioned a church woven into everyday city life. With financial support from U.S. Steel, the building included a gym, theater, music studio, cafeteria, and commercial space. Its doors opened throughout the week for community activities.",
        ],
      },
      {
        heading: "The city and the congregation changed",
        paragraphs: [
          "That vision had limits. The Indiana Historical Bureau records that the congregation remained segregated, even as the church offered programs for Black residents and immigrants. Membership peaked in the 1950s, then fell as white residents moved to the suburbs. The church closed in 1975.",
        ],
      },
      {
        heading: "A place that looks like a ghost story",
        paragraphs: [
          "The Gothic building found another life in photographs and on screen. TimesTravel includes City Methodist in its roundup of haunted churches and notes its use as a location for A Nightmare on Elm Street and Transformers 3.",
          "That eerie reputation is different from a documented ghost encounter. The sources here establish the church’s history and its place in spooky travel writing, rather than a specific haunting. On this map, it is a place to remember the people and ambitions behind the architecture.",
        ],
      },
    ],
    sources: [
      {
        publication: "Indiana Historical Bureau",
        title: "City Church: historical marker and research notes",
        url: "https://www.in.gov/history/state-historical-markers/find-a-marker/find-historical-markers-by-county/indiana-historical-markers-by-county/city-church/",
      },
      {
        publication: "TimesTravel",
        title: "10 haunted churches with a bone-chilling history",
        url: "https://timesofindia.indiatimes.com/travel/10-haunted-churches-with-a-bone-chilling-history-for-a-halloween-visit-this-year/articleshow/61049340.cms",
      },
    ],
  },
];
