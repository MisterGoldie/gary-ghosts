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
  {
    id: "diana-of-the-dunes",
    number: "03",
    title: "Diana of the Dunes",
    nickname: "Diana of the Dunes",
    category: "Shoreline folklore",
    dates: "1915–1925",
    address: "Miller shoreline / West Beach connection",
    position: { x: 88, y: 33.5 },
    preview:
      "A woman who left city life for the dunes became a lakeshore legend. Some say she never really left the beach.",
    introduction:
      "Along Lake Michigan, a ghost story follows a woman who chose the dunes over city life. Indiana Dunes Tourism recounts reports of Diana’s ghost walking the beach. Behind that legend was Alice Mabel Gray, a writer, reader, and advocate for the landscape she called home.",
    sections: [
      {
        heading: "The woman behind Diana",
        paragraphs: [
          "In 1915, Alice left Chicago to live along Indiana’s shoreline. She had studied at the University of Chicago and worked at the U.S. Naval Observatory. Life among the dunes offered the independence she had been searching for, though shelter and everyday supplies took work.",
          "She named one of her beach shacks Driftwood. Newspapers fascinated by her unconventional life gave her the name Diana of the Dunes, often turning her experiences into sensational stories.",
        ],
      },
      {
        heading: "Her connection to Miller",
        paragraphs: [
          "Alice’s life reached beyond her cabin. The National Park Service describes her walking to Miller to sell perch and buy supplies. She also borrowed books from Miller’s public library. The figure who seemed so mysterious in the headlines was a familiar reader in town.",
        ],
      },
      {
        heading: "The story that stayed on the shore",
        paragraphs: [
          "Alice died in 1925. In the folklore that followed, she remained a presence along the beach she loved: a woman seen walking the shoreline, her spirit lingering among the dunes. These sightings belong to the local ghost legend, rather than an established account of supernatural events.",
          "Her conservation legacy has a lasting place here, too. West Beach honors her with Diana’s Dune and the Diana of the Dunes Dare trail experience. Her story connects Miller with the dunes farther east; the shoreline marker on this illustrated map represents that broader connection.",
        ],
      },
    ],
    sources: [
      {
        publication: "National Park Service",
        title: "Alice Gray: the life of Diana of the Dunes",
        url: "https://www.nps.gov/people/alice-gray.htm",
      },
      {
        publication: "Indiana Dunes Tourism",
        title: "Diana Dunes Dare: hiking adventure and ghost story",
        url: "https://www.indianadunes.com/blog/post/diana-dunes-dare-hiking-adventure-and-ghost-story-at-indiana-dunes-national-park/",
      },
      {
        publication: "Historical Society of Ogden Dunes",
        title: "Diana of the Dunes: myth and reality",
        url: "https://odhistory.org/diana-of-the-dunes-myth-and-reality/",
      },
    ],
  },
];
