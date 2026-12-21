import type { viMuseum } from '@/lib/i18n/messages/vi/museum';
import type { DeepMessageShape } from '@/lib/i18n/types';

export const enMuseum: DeepMessageShape<typeof viMuseum> = {
  lobby: {
    title: 'Tomato Science Museum',
    subtitle: 'Interactive galleries about life and the universe',
    humanCardTitle: 'Human evolution',
    humanCardDescription: 'A 500-million-year journey from ancient seas to the digital age',
    humanCardPosterAlt:
      'Specimen diorama preview for the Human evolution gallery at the Tomato Science Museum',
    enter: 'Enter the gallery',
    comingSoon: 'Coming soon',
    comingSoonTitle: 'Next gallery',
    comingSoonDescription:
      'New interactive stories about the cosmos and the natural world are being prepared for upcoming visits.',
  },
  nav: {
    backToTomato: 'Back to Tomato',
    backToLobby: 'Museum lobby',
    theme: 'Appearance',
    themeLight: 'Light',
    themeDark: 'Dark',
    themeToLight: 'Switch to Light appearance',
    themeToDark: 'Switch to Dark appearance',
    soundOn: 'Sound on',
    soundOff: 'Sound off',
    map: 'Evolution map',
    credits: 'Credits',
  },
  boot: {
    loading: 'Preparing the gallery…',
  },
  intro: {
    title: 'THE SHAPE OF TIME',
    subtitle: 'The 500-million-year journey that made us',
    start: 'Begin the journey',
    skip: 'Skip',
    narrationRegionAria: 'Opening narration',
  },
  stage: {
    progress: '{current} / {total}',
    exploreDossier: 'Explore dossier',
    backToOverview: '← Back to overview',
    nextHotspot: 'Next →',
    prevHotspot: '← Previous',
    nextStage: 'Next exhibit',
    prevStage: 'Previous exhibit',
    mainSpecimen: 'Main specimen',
    changedAnnouncement: 'Exhibit {index}: {name}',
    modelUnavailable:
      'This exhibit could not be displayed right now. You can still read the dossier or move to another exhibit.',
  },
  dossier: {
    hook: 'In a sentence',
    story: 'The story',
    legacy: 'Its legacy in you',
  },
  category: {
    ecology: 'Ecology',
    hazard: 'Hazards & events',
    intellect: 'Mind & culture',
  },
  common: {
    close: 'Close',
  },
  outro: {
    message:
      'From a tiny spark of life on the sea floor — to the only species that can look back at its own home.',
    viewMap: 'View the evolution map',
    restart: 'Start the journey again',
    backToExhibit: 'Back to exhibit {index}',
  },
  map: {
    selectHint: 'Select an exhibit to jump there, or choose a related branch to learn more.',
    branchesFrom: 'Branches near: {stage}',
    jumpToExhibit: 'Go to exhibit {index}',
    visitedTag: 'Visited',
    treeAria: 'Branching evolution tree diagram',
    branchDetailTitle: 'Related branch details',
  },
  fallback: {
    unsupported:
      "Your device can't display the 3D space right now. You can still explore the illustrated edition.",
    contextLost: 'The 3D space was interrupted, so we switched to the illustrated edition.',
    retry3d: 'Try the 3D space again',
  },
  reading: {
    editionLabel: 'Illustrated edition',
    tableOfContents: 'Contents',
    hotspotsHeading: 'Points of discovery',
    posterAlt: 'Exhibit {index} diorama: {species}',
    posterUnavailable: 'Archival specimen {code}',
    discoveredTag: 'Discovered',
    chapterCount: '{count} exhibits',
    loadError: 'Unable to load the gallery content. Please try again.',
    retryLoad: 'Try again',
  },
  credits: {
    heading: 'Credits',
    subtitle: 'Archival sources, specimens, and imagery featured in the Tomato Science Museum.',
    license: 'Licence',
    loading: 'Loading attribution records…',
    loadError: 'Unable to load the attribution records. Please try again.',
    retry: 'Try again',
    authorLabel: 'Author',
    sourceLink: 'View source',
    audioNote:
      'All ambient nature soundscapes are synthesized directly in your browser without external audio recordings.',
    modelsSection: '3D specimens & dioramas',
    texturesSection: 'Earth & atmosphere imagery',
    postersSection: 'Exhibit illustrations',
    entryCount: '{count} records',
    licenses: {
      cc0: 'CC0 1.0',
      ccBy: 'CC-BY 4.0',
      publicDomain: 'Public domain',
      ownWork: 'Original work',
      aiGenerated: 'Assisted creation',
    },
  },
  aria: {
    timeline: 'Exhibit timeline',
    hotspotMarker: 'Explore: {title}',
    canvas: '3D exhibit space. Use the up and down arrow keys to change exhibits.',
    discoveryChips: 'Exhibit points of discovery',
    dragToClose: 'Swipe down to close',
  },
};
