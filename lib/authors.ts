export interface Author {
  key: string; // matches Frontmatter.author and the URL /authors/<key>
  name: { ru: string; uz: string };
  alternateName?: string; // feeds Person.alternateName in jsonld.ts
  role: { ru: string; uz: string };
  bio: { ru: string; uz: string };
  image: string; // /authors/<key>.jpg, relative to /public
  sameAs: string[]; // LinkedIn, Threads, GitHub, Telegram — feeds Person.sameAs in jsonld.ts
  isFounder: boolean;
  /**
   * The author's canonical profile on the main site. When set, Person.@id and
   * Person.url point there, so the blog and aisolution.uz describe one person
   * instead of two (search engines and AI answers otherwise split the entity).
   */
  profile?: { id: string; url: string; image: string };
  /** Set for guest authors from a partner company: Person.worksFor points there instead of AISolution. */
  organization?: { name: string; url: string };
}

/**
 * The single source of truth for who is allowed to publish. A post whose
 * `author` key isn't here fails validation in lib/content.ts (задача 4) —
 * this is the guard against fake bylines from claude.md, задача 2.
 *
 * Students are added here the same way, with isFounder: false. Their
 * affiliation to the AISolution Organization is derived from isFounder,
 * not stored twice — see lib/jsonld.ts (задача 5).
 */
export const authors: Record<string, Author> = {
  "abbas-khamidov": {
    key: "abbas-khamidov",
    // The URL key stays "abbas-khamidov": posts on the server reference it.
    name: {
      ru: "Аббос Хамидов",
      uz: "Abbos Khamidov"
    },
    alternateName: "Abbos Khamidov",
    role: {
      ru: "Основатель и CEO AISolution",
      uz: "AISolution asoschisi va CEO"
    },
    bio: {
      ru: "Собирает продуктовые и рыночные сигналы в жесткие выводы: где есть спрос, где только презентация и что реально можно строить.",
      uz: "Mahsulot va bozor signallarini qat'iy xulosalarga aylantiradi: qayerda talab bor, qayerda faqat taqdimot va nimani real qurish mumkin."
    },
    // Byte-identical copy of the main site's portrait, so one face goes with the name everywhere.
    image: "/authors/abbos-khamidov.jpg",
    sameAs: [
      "https://aisolution.uz/abbos-khamidov",
      "https://www.linkedin.com/in/abbos-khamidov-8a469a212/",
      "https://github.com/abbos-khamidov",
      "https://career.habr.com/adamsmidov"
    ],
    isFounder: true,
    profile: {
      id: "https://aisolution.uz/abbos-khamidov#person",
      url: "https://aisolution.uz/abbos-khamidov",
      image: "https://aisolution.uz/team/abbos-khamidov-2026.jpg"
    }
  },
  "abdulaziz-ermatov": {
    key: "abdulaziz-ermatov",
    name: {
      ru: "Абдулазиз Ерматов",
      uz: "Abdulaziz Ermatov"
    },
    role: {
      ru: "Автор, TezCode",
      uz: "Muallif, TezCode"
    },
    bio: {
      ru: "Автор материалов TezCode в блоге AISolution.",
      uz: "AISolution blogida TezCode materiallari muallifi."
    },
    image: "/authors/abdulaziz-ermatov.jpg",
    sameAs: [],
    isFounder: false,
    organization: { name: "TezCode", url: "https://www.tezcode.dev" }
  },
  aisolution: {
    key: "aisolution",
    name: {
      ru: "AISOLUTION Editorial",
      uz: "AISOLUTION editorial"
    },
    role: {
      ru: "Редакционный desk",
      uz: "Tahririyat desk"
    },
    bio: {
      ru: "Редакция AISOLUTION отделяет мнение от счета: что мы видим в продукте, куда смотрит рынок и почему вывод не должен быть случайным.",
      uz: "AISOLUTION tahririyati fikrni hisobdan ajratadi: mahsulotda nimani ko'ramiz, bozor qayerga qarayapti va xulosa nega tasodifiy bo'lmasligi kerak."
    },
    image: "/authors/aisolution-editorial.svg",
    sameAs: [],
    isFounder: false
  }
};

export class UnknownAuthorError extends Error {
  constructor(key: string) {
    const known = Object.keys(authors);
    const knownList = known.length > 0 ? known.join(", ") : "(реестр пуст)";
    super(
      `Unknown author key "${key}". Add this author to lib/authors.ts before the post can be built. Known keys: ${knownList}`
    );
    this.name = "UnknownAuthorError";
  }
}

/**
 * Resolves an author key to its registry entry, throwing when the key is
 * missing so an unregistered byline fails the build instead of shipping.
 */
export function resolveAuthor(key: string): Author {
  const author = authors[key];
  if (!author) {
    throw new UnknownAuthorError(key);
  }
  return author;
}

export function listAuthors(): Author[] {
  return Object.values(authors);
}

export function isKnownAuthor(key: string): boolean {
  return key in authors;
}
