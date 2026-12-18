// Sections of the landing page, shared by the landing page itself and the one top navbar.
export const SECTION_LINKS = [
    ['services', 'Services'],
    ['how-it-works', 'How it works'],
    ['privacy', 'Privacy'],
    ['faq', 'FAQ'],
    ['about', 'About'],
];

export const scrollToSection = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
};
