// John Paul Junglen's portfolio (jape.syncstock.io): every word on it,
// written as a walk through my story in four chapters. Images and the
// video live in client/public/portfolio (width/height are the files' own,
// so the page doesn't jump while they load).

export const ME = {
  name: "John Paul Junglen",
  firstName: "John Paul",
  title: "Product Designer",
  role: "I design software the way I learned retail: on the floor, next to the people using it.",
  intro:
    "Hi, I'm John Paul. For seven years I've worked the floor of a busy sneaker shop in Dallas, and along the way I designed and built SyncStock, a restock-alert platform that's now live on the Shopify App Store. Let me walk you through how I got here and how I work.",
  email: "j.junglen@gmail.com",
  location: "Dallas, TX",
  resume: "/portfolio/JohnPaul-Junglen-Resume.pdf",
  site: "https://syncstock.io",
  url: "https://jape.syncstock.io",
  photo: {
    webp: "/portfolio/headshot.webp",
    jpg: "/portfolio/headshot.jpg",
    alt: "John Paul Junglen smiling in a dark suit and tie against a gray backdrop",
  },
  description:
    "John Paul Junglen, product designer in Dallas. Designed and built SyncStock, a restock-alert platform on the Shopify App Store. Case studies, wireframes and the full app.",
};

// The four stops on the page, in order (also the header links)
export const CHAPTERS = [
  { id: "floor", n: "01", label: "The shop floor", short: "Story" },
  { id: "work", n: "02", label: "Building SyncStock", short: "Work" },
  { id: "process", n: "03", label: "How I design", short: "Process" },
  { id: "about", n: "04", label: "What's next", short: "About" },
];

export const FLOOR = {
  title: "It started with a problem I saw every day",
  body: [
    "At The Laboratory DTX, a high-volume sneaker consignment store, I run intake, authentication, stock and our eBay channel. Every week, customers asked the same thing: \"Can you tell me when this comes back in my size?\"",
    "We'd write names on sticky notes and lose half of them. Pairs sold to whoever walked in first, and the people who'd waited the longest never heard about them. I knew there had to be a better way, so I started sketching one.",
  ],
  facts: [
    ["7 years", "on the shop floor"],
    ["1,385", "store visitors a month on SyncStock"],
    ["3,400+", "restock alerts sent a month"],
  ],
};

export const STACK = ["Product design", "Wireframes & prototypes", "React + Tailwind", "Node + PostgreSQL", "Shopify app", "Live since 2026"];

// Every part of SyncStock (tap one to see it full size)
export const SCREENS = [
  {
    src: "/portfolio/storefront.png",
    width: 1600,
    height: 900,
    title: "Shopper storefront",
    alt: "SyncStock shopper storefront showing sneakers in the shopper's saved sizes, with prices and condition tags",
    note: "Each store gets a branded site on its own subdomain. Shoppers save their sizes once and see what's in stock for them first.",
  },
  {
    src: "/portfolio/alerts.png",
    width: 1600,
    height: 900,
    title: "Restock and size alerts",
    alt: "A shopper's tracked items with alert toggles, next to the restock email they receive",
    note: "Track a shoe in a size, or turn on new arrivals in your sizes. Alerts go out by email and web push, batched so a drop arrives as one message.",
  },
  {
    src: "/portfolio/cards.png",
    width: 1600,
    height: 900,
    title: "Sneakers, clothing and cards",
    alt: "Product grid mixing sneakers, apparel and graded trading cards, with category-specific filters",
    note: "One product grid for three very different catalogs, with filters that change per category (sizes, conditions, grades).",
  },
  {
    src: "/portfolio/browse.png",
    width: 1920,
    height: 1080,
    title: "Browse inventory",
    alt: "Browse inventory page in list view with search, brand and price filters and a size sidebar",
    note: "List, 2-column and 4-column views with search, brand and price filters, and a pop-out for every product.",
  },
  {
    src: "/portfolio/dashboard.png",
    width: 1600,
    height: 900,
    title: "Merchant dashboard",
    alt: "Merchant dashboard with revenue attributed to alerts, shoppers waiting on items, and a notification funnel",
    note: "Revenue credited to alerts, shoppers waiting, and what to restock next, for the store owner.",
  },
  {
    src: "/portfolio/shopify-admin.png",
    width: 1920,
    height: 1080,
    title: "Shopify admin app",
    alt: "SyncStock running as a sales channel inside the Shopify admin, with account, publishing and storefront settings",
    note: "A sales channel embedded in the Shopify admin, built to Shopify's Polaris guidelines, with billing and product publishing.",
  },
  {
    src: "/portfolio/landing.png",
    width: 1440,
    height: 900,
    title: "Marketing site",
    alt: "syncstock.io home page headline \"Turn every restock into a sale\" above a preview of the dashboard",
    note: "syncstock.io: the page merchants land on, with the real dashboard drawn from sample data.",
  },
  {
    src: "/portfolio/pricing.png",
    width: 1440,
    height: 900,
    title: "Pricing",
    alt: "SyncStock pricing page with one plan at $50 a month and a 7-day free trial",
    note: "One plan, $50 a month with a 7-day free trial, billed through Shopify.",
  },
];

// Design process case studies: problem → wireframes → decisions → result
export const CASES = [
  {
    slug: "size-alert-picker",
    title: "One customer's Kobe request became a smart shoe-line picker",
    short: "It started with one shopper at the counter",
    date: "Dec 2026",
    image: "/portfolio/wf-picker.png",
    width: 2200,
    height: 800,
    alt: "Four phone wireframes: the profile setting with shoe-line chips, the product pop-out shortcut, the confirmation with Undo, and the resulting email",
    problem:
      "A regular told me he only wanted alerts for Kobes in his size. SyncStock could only send everything in a size, so he'd either get buried in shoes he didn't care about or turn alerts off completely. I didn't want to lose him.",
    stats: [
      ["Alerts a week", "700+"],
      ["Shoe lines known", "150+"],
      ["Past sales searched", "7,300"],
    ],
    wireframeNote:
      "I sketched four screens: the profile setting, a shortcut on the product pop-out, the confirmation with Undo, and the email it produces.",
    decisions: [
      "My first version added a new kind of alert, and it felt clunky. I folded it into the size alerts people already had: Everything, or Only what I pick.",
      "I built the choices from what the store actually carries and has sold, so Kobe, Jordan 1 through 40 and Dunk show up, and odd catalog words don't.",
      "Search forgives typos using the store's own words: \"orden\" finds Jordan, and \"jordan 111\" offers Jordan 11 or Jordan 1.",
      "Reviewing it with the store, we cut the stock counts and \"sold here before\" labels. It's a notification setting, not a catalog.",
    ],
    result:
      "It shipped to every store. Shoppers pick a line, a model or a single shoe in a couple of taps, and only matching new arrivals reach them. That one customer gets his Kobes.",
  },
  {
    slug: "email-buy-now",
    title: "Only 6% clicked our alert emails, so I cut the path to the cart from three steps to one",
    short: "When the numbers told me something was off",
    date: "Dec 2026",
    image: "/portfolio/wf-email.png",
    width: 1840,
    height: 940,
    alt: "Two email wireframes: several shoes with a Buy now button on each row, and a single shoe with Buy now as the main button",
    problem:
      "Sales had stopped being credited to alerts, and I wanted to know why. The data was clear: of 476 alert emails, only 30 were clicked. The button sent people to the SyncStock dashboard, then a pop-up, then Buy now. Three steps before they even saw the store's cart.",
    stats: [
      ["Emails sent", "476"],
      ["Clicked", "6%"],
      ["Steps to cart", "3 → 1"],
    ],
    wireframeNote: "The email with several shoes (a Buy now on each row), and with one (Buy now becomes the main button).",
    decisions: [
      "I kept the Buy now buttons small and outlined, not big and colorful, so Gmail keeps the email out of the Promotions tab.",
      "Each Buy now uses the same tracked link as the app, so a purchase made later still gets credited.",
      "If the pair sold since the email went out, the link opens the shoe in SyncStock instead of an empty cart.",
      "Email security scanners that open every link aren't counted as real clicks.",
    ],
    result:
      "Now it's one tap from the inbox to the store's cart with the exact pair inside, and every tap is measured against that 6% starting point.",
  },
  {
    slug: "merchant-dashboard",
    title: "Redesigning the dashboard so store owners can see what's working",
    short: "Making the numbers tell a story",
    date: "Dec 2026",
    image: "/portfolio/wf-dashboard.png",
    width: 2200,
    height: 1800,
    alt: "Dashboard wireframe with five KPI cards compared to the previous period, a views-over-time chart, funnel, click sources, visitor heatmap and top products",
    problem:
      "Store owners couldn't tell whether alerts were working. The old dashboard showed all-time totals with no trend, so a month with 3,414 alerts and only 9 clicks still looked fine.",
    stats: [
      ["Alerts in 30 days", "3,414"],
      ["Store visitors", "1,385"],
      ["Shopper clicks", "9"],
    ],
    wireframeNote: "Numbers against the previous period, a chart over time, the funnel, where clicks come from, a visitor heatmap and top products.",
    decisions: [
      "Every number is compared with the previous period, and tapping a card charts it over time.",
      "After a review I removed the small sparklines and trend lines. Plain numbers read faster.",
      "Tapping a product narrows the whole dashboard to that one shoe.",
      "Recent activity got a View all with search and filters, and long shoe names wrap instead of getting cut off on phones.",
    ],
    result: "The drop-off is now obvious at a glance. That's exactly what led me to redesign the alert email next.",
  },
];

export const NEXT = {
  title: "What I'm looking for next",
  body: [
    "I want to bring this way of working to a product team: talk to the people using the software, sketch fast, test with real numbers, and ship. I'm especially drawn to tools for small businesses that sell, print and ship physical goods, because that's the world I've lived in.",
    "Along the way I studied Mathematics at the University of Oklahoma and earned Codecademy's Full-Stack Engineer certification, which is why I can design a flow and know what the data underneath has to support.",
  ],
};
