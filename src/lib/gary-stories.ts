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
  labelPosition?: "above" | "below";
  image?: {
    src: string;
    alt: string;
    width: number;
    height: number;
    caption?: string;
  };
  bookImage?: {
    src: string;
    alt: string;
    width: number;
    height: number;
    caption?: string;
  };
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
    image: {
      src: "/demon.webp",
      alt: "Black-and-white exterior of the Demon House, showing its enclosed front porch and gabled roof.",
      width: 1200,
      height: 630,
      caption: "The Demon House on Carolina Street in Gary, Indiana.",
    },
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
    image: {
      src: "/citymethod.WEBP",
      alt: "Black-and-white view of City Methodist Church's Gothic stone exterior, with tall arched windows and ivy growing along the walls.",
      width: 1500,
      height: 1220,
      caption: "City Methodist Church in Gary, Indiana.",
    },
    bookImage: {
      src: "/bookcitymed.WEBP",
      alt: "Black-and-white view of City Methodist Church beneath a dramatic sky.",
      width: 1500,
      height: 1177,
      caption: "City Methodist Church in Gary, Indiana.",
    },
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
    image: {
      src: "/beach.webp",
      alt: "Black-and-white view of Lake Michigan's shoreline at Miller, with small boats resting on the sandy beach.",
      width: 690,
      height: 445,
      caption: "Lake Michigan beach in Miller, Indiana.",
    },
    bookImage: {
      src: "/bookdiana.WEBP",
      alt: "Archival black-and-white photograph of beachgoers and children among the dunes beside Lake Michigan.",
      width: 2048,
      height: 1342,
      caption: "Beachgoers along Lake Michigan.",
    },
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
  {
    id: "st-marys-mercy-hospital",
    number: "04",
    title: "St. Mary’s Mercy Hospital",
    nickname: "St. Mary’s Mercy",
    category: "Reported encounters",
    dates: "June 2014",
    address: "540 Tyler Street",
    position: { x: 33, y: 57.5 },
    labelPosition: "below",
    image: {
      src: "/hospital.webp",
      alt: "Black-and-white aerial view of St. Mary's Mercy Hospital and its surrounding neighborhood.",
      width: 1200,
      height: 810,
      caption: "St. Mary's Mercy Hospital in Gary, Indiana.",
    },
    preview:
      "Investigators described shadows and unexplained sounds in corridors that no longer held patients.",
    introduction:
      "St. Mary’s Mercy Hospital cared for generations of Gary residents. After the hospital closed, unused portions of the complex drew paranormal investigators. A Ghost Research Society visit on June 28, 2014, produced accounts of strange experiences, alongside doubts about what caused them.",
    sections: [
      {
        heading: "Before the corridors fell quiet",
        paragraphs: [
          "The hospital began in 1908 in a group of houses, then expanded as Gary grew. Its larger building opened in 1914 near Sixth Avenue and Tyler Street. Caregiving and everyday work filled the spaces that later acquired an eerie reputation.",
        ],
      },
      {
        heading: "Shadows on the fifth floor",
        paragraphs: [
          "In the society’s 2014 report, investigator Michael Wright described shadows near the fifth-floor records room, unusual recorded noises, and draining equipment batteries. Other members reported a moving light down a hallway and sounds they could not readily explain.",
        ],
      },
      {
        heading: "What the investigators could not settle",
        paragraphs: [
          "The same report describes dripping water, street noise, and possible human activity complicating recordings. Some investigators reported little or nothing unusual. These are attributed experiences from a particular visit; the report does not establish that spirits were present.",
        ],
      },
    ],
    sources: [
      {
        publication: "Ghost Research Society",
        title: "St. Mary’s Hospital investigation, June 28, 2014",
        url: "https://ghostresearch.org/Investigations/hospital2.html",
      },
      {
        publication: "Northwest Indiana Regional Development Authority",
        title: "Former Saint Mary Mercy Hospital: site identification (PDF)",
        url: "https://www.in.gov/rda/files/ATTACHMENT%20B%20-%20HRM%20Report%20-%20SITE%202.pdf?language_id=1",
      },
    ],
  },
  {
    id: "gary-works-ghosts",
    number: "05",
    title: "Ghosts of Gary Works",
    nickname: "Gary Works",
    category: "Millworker folklore",
    dates: "Industrial folklore",
    address: "Gary Works workers",
    position: { x: 27, y: 33 },
    image: {
      src: "/steelmill.webp",
      alt: "Black-and-white view of Gary Works steel mill, with factory buildings, smokestacks, and smoke rising above the complex.",
      width: 2015,
      height: 1360,
      caption: "U.S. Steel's Gary Works in Gary, Indiana.",
    },
    bookImage: {
      src: "/worksbook.webp",
      alt: "Steelworkers cutting and handling steel at Gary Works.",
      width: 1382,
      height: 1138,
      caption: "Steelworkers at Gary Works in Gary, Indiana.",
    },
    preview:
      "In stories passed among steelworkers, a familiar voice or the smell of a cigar could recall a coworker who never came home.",
    introduction:
      "The mills shaped Gary’s working life, and their stories carried the memory of people lost on the job. In Haunted Gary, folklorist Ursula Bielski collected accounts of voices, unexplained smells, and encounters linked by storytellers to fatal accidents.",
    sections: [
      {
        heading: "A city built around steel",
        paragraphs: [
          "Construction of Gary Works began in 1906, alongside the planning of the town itself. The Indiana Historical Society preserves records of that shared beginning. The mill and the city grew together, giving industrial work a central place in local memory.",
        ],
      },
      {
        heading: "A voice beside the tracks",
        paragraphs: [
          "One account in Bielski’s collection describes a worker hearing a male voice near the place where a colleague had died in a rail accident. The story treats the brief call as a reminder of someone whose absence was still felt on the job.",
        ],
      },
      {
        heading: "The smell of a familiar cigar",
        paragraphs: [
          "Another account describes cigar smoke appearing after a coworker’s death. The man had been remembered for smoking during lunch, making the unexplained smell feel personal to those telling the story.",
          "These are published workplace legends, rather than verified supernatural events. The marker represents the wider Gary Works setting; the accounts do not establish a precise spot for a ghost sighting.",
        ],
      },
    ],
    sources: [
      {
        publication: "Ursula Bielski / The History Press",
        title: "Haunted Gary: Nerves of Steel (book preview)",
        url: "https://www.perlego.com/book/2429668/haunted-gary-pdf",
      },
      {
        publication: "Indiana Historical Society",
        title: "United States Steel Corporation, Gary Works: collection guide (PDF)",
        url: "https://indianahistory.org/wp-content/uploads/united-states-steel-corporation-gary-works.pdf",
      },
    ],
  },
  {
    id: "cline-avenue-ghost",
    number: "06",
    title: "The Cline Avenue Ghost",
    nickname: "Cline Avenue Ghost",
    category: "Roadside folklore",
    dates: "20th-century accounts",
    address: "Cline Avenue / former Cudahy neighborhood",
    position: { x: 6.5, y: 45.5 },
    image: {
      src: "/cline.webp",
      alt: "Page 5 of The Observer from October 31, 1988, showing the Associated Press article about Cline Avenue ghost legends.",
      width: 1132,
      height: 1132,
      caption: "Cline Avenue ghost coverage in The Observer, October 31, 1988, page 5.",
    },
    preview:
      "A woman accepts a ride along Cline Avenue. By the time the driver reaches her destination, the passenger has vanished.",
    introduction:
      "Along the Gary–East Chicago border, an ordinary ride becomes a ghost story. Tales associated with Cline Avenue and the former Cudahy area describe a woman who accepts a lift, then leaves a driver wondering who was really in the car.",
    sections: [
      {
        heading: "A passenger who disappears",
        paragraphs: [
          "Folklore: Selected Essays, published by Indiana University Press, records a local version of the vanishing hitchhiker. Motorists pick up a woman along Cline Avenue and take her toward an address she names. When they get there, she is no longer in the vehicle.",
          "One account came from a woman who said the driver was her brother, a cabbie. The collection places these stories along Cline Avenue in East Chicago and the Cudahy strip between East Chicago and Gary.",
        ],
      },
      {
        heading: "The cab fare no one could collect",
        paragraphs: [
          "An Associated Press report printed in The Observer on October 31, 1988, describes a related Cudahy legend set around Halloween 1966. A cabdriver returns to a house to collect an unpaid fare. The woman at the door recognizes his passenger from a photograph: it is her daughter, who has been dead for years.",
          "The same article treats the Cline Avenue Ghost and the Cudahy Ghost as different apparitions, and records several explanations for the hauntings.",
        ],
      },
      {
        heading: "One road, several versions",
        paragraphs: [
          "Other tellings involve a grieving mother searching near the Calumet River. These are recurring local legends with different characters and endings. The sources preserve the stories people told; they do not establish a supernatural encounter.",
          "The map pin represents that broader connection at Gary's western edge. Accounts do not identify one agreed-upon location.",
        ],
      },
    ],
    sources: [
      {
        publication: "Indiana University Press",
        title: "Folklore: Selected Essays — Cline Avenue and Cudahy accounts",
        url: "https://publish.iupress.indiana.edu/read/folklore-selected-essays/section/fbfcc891-17f1-4d28-9598-25e1a1c95a8b",
      },
      {
        publication: "Associated Press / The Observer",
        title: "Ghosts roaming Cline Ave. in Ind. (October 31, 1988, page 5)",
        url: "https://archives.nd.edu/observer/v22/1988-10-31_v22_043.pdf#page=5",
      },
    ],
  },
];
