import type { ExhibitContent } from '@/lib/science-museum/types';

export const humanContentEn: ExhibitContent = {
  intro: {
    title: 'THE SHAPE OF TIME',
    subtitle: 'The 500-million-year journey that made us',
    beats: [
      'Among hundreds of billions of galaxies drifting quietly through endless dark…',
      'Gliding through the luminous star-dust arms of the Milky Way…',
      'Sweeping past an ordinary yellow star blazing quietly across the vast dark…',
      'A deep blue planet emerges, where liquid water, drifting clouds and minerals meet…',
      'Our story begins on a sunlit sea floor, with a tiny creature that had no backbone at all.',
    ],
  },
  outro: {
    message:
      'From a tiny spark of life on the sea floor — to the only species that can look back at its own home.',
  },
  stages: {
    'stage-01-pikaia': {
      chapterName: 'Chapter I: From ocean to land',
      speciesName: 'An early chordate relative',
      scientificName: 'Pikaia gracilens',
      eraName: 'Cambrian Period',
      timeAgo: '~508 million years ago',
      watermarkText: 'CAMBRIAN',
      telemetry: [
        { label: 'AGE', value: '508 million years ago' },
        { label: 'HABITAT', value: 'Shallow Cambrian sea floor' },
        { label: 'TURNING POINT', value: 'A flexible notochord' },
      ],
      dossier: {
        hookSentence:
          'No longer than a finger, yet the flexible rod inside this tiny body is an early sketch of every backbone to come.',
        evolutionStory:
          'During the Cambrian "explosion" of life, when the oceans first filled with predators bearing eyes and grasping claws, Pikaia was among the earliest creatures with a notochord — a flexible rod running along its back — and blocks of V-shaped muscles that let its body ripple through the water. It may not be our direct ancestor, but it represents the original body plan: two mirrored sides, a head, a tail and a nerve cord along the back. Fish, amphibians, reptiles, mammals and humans all inherited that plan.',
        legacyInYou:
          'When you were an embryo just a few weeks old, a notochord formed inside you too and guided the growth of your spine; traces of it still live on in the cores of your spinal discs.',
      },
      hotspots: {
        anomalocaris: {
          roleLabel: 'PREDATOR',
          title: 'Anomalocaris',
          hoverTeaser: 'Half-metre predator with sharp compound eyes and spiny grasping claws.',
          description:
            "One of the ocean's first large predators, up to about half a metre long, with sharp compound eyes and two spiny grasping appendages in front of its mouth. Pressure from hunters like this helped push small animals toward keener senses and nimble swimming.",
        },
        microbial_mat: {
          roleLabel: 'FOOD SOURCE',
          title: 'Microbial mats & plankton',
          hoverTeaser: 'Photosynthetic mats and drifting plankton powering the Cambrian sea floor.',
          description:
            'On the Cambrian sea floor, mats of photosynthetic bacteria and drifting plankton powered the whole ecosystem. Small animals like Pikaia probably lived on organic particles carried by the water.',
        },
        burgess_shale: {
          roleLabel: 'EVIDENCE',
          title: 'The Burgess Shale',
          hoverTeaser: 'Fine 508-million-year-old mud preserving rare soft-bodied fossils.',
          description:
            "In Canada's Rocky Mountains, fine Cambrian mud buried animals so quickly that even their soft bodies were preserved. This is where scientists found Pikaia along with hundreds of other strange species — a rare window onto the ocean of 508 million years ago.",
        },
      },
    },
    'stage-02-tiktaalik': {
      chapterName: 'Chapter I: From ocean to land',
      speciesName: 'A fish with limb-like fins',
      scientificName: 'Tiktaalik roseae',
      eraName: 'Devonian Period',
      timeAgo: '~375 million years ago',
      watermarkText: 'DEVONIAN',
      telemetry: [
        { label: 'AGE', value: '375 million years ago' },
        { label: 'HABITAT', value: 'Shallow waterways near the shore' },
        { label: 'TURNING POINT', value: 'Wrist joints & a mobile neck' },
      ],
      dossier: {
        hookSentence:
          'The moment a fish fin first learned to push against the mud and lift a body out of the water.',
        evolutionStory:
          'Living in shallow, root-choked, oxygen-poor waters, Tiktaalik was part fish, part four-legged animal. It still had gills and scales, but also simple lungs, a flat skull with eyes on top, and a neck that let it turn its head without turning its whole body. Inside its front fins were the beginnings of a shoulder, elbow and wrist — strong enough to prop itself up in the shallows.',
        legacyInYou:
          'The arm you use to hold things or swipe a screen follows the same "one bone, two bones, many little bones" pattern that had already appeared in the fins of fish like Tiktaalik.',
      },
      hotspots: {
        archaeopteris_forest: {
          roleLabel: 'HABITAT',
          title: 'The first Archaeopteris forests',
          hoverTeaser: "Earth's first forests greening the land and shaping shallow riverbanks.",
          description:
            "Earth's first forests, built by trees such as Archaeopteris, greened the land, created rich soils and changed the atmosphere. Their roots and fallen leaves turned riverbanks into cramped shallows — where a fin that could push off the bottom became a real advantage.",
        },
        arthropods: {
          roleLabel: 'FOOD SOURCE',
          title: 'Land arthropods',
          hoverTeaser: 'Early spiders and millipedes offering rich food ashore.',
          description:
            'Before backboned animals came ashore, the land already belonged to early spider relatives, millipedes and other arthropods. This protein-rich, uncontested food was a big reward for any animal bold enough to leave the water.',
        },
        dunkleosteus: {
          roleLabel: 'PREDATOR',
          title: 'Giant armoured fish Dunkleosteus',
          hoverTeaser: 'Giant armoured fish with shear-like bony jaws patrolling deeper waters.',
          description:
            'Devonian seas held armoured fish several metres long, with bony jaws as sharp as shears. Shallow coastal waters offered relative safety from giants like these.',
        },
      },
    },
    'stage-03-purgatorius': {
      chapterName: 'Chapter I: From ocean to land',
      speciesName: 'An early primate relative',
      scientificName: 'Purgatorius',
      eraName: 'Earliest Paleocene, just after the asteroid impact',
      timeAgo: '~66 million years ago',
      watermarkText: 'PALEOCENE',
      telemetry: [
        { label: 'AGE', value: '66 million years ago' },
        { label: 'HABITAT', value: 'Forests recovering after the impact' },
        { label: 'TURNING POINT', value: 'Flexible ankles for climbing' },
      ],
      dossier: {
        hookSentence:
          'As the giants fell beneath a sky of ash, a creature the size of a mouse quietly inherited the planet.',
        evolutionStory:
          'For more than 100 million years, mammals were mostly small night-time creatures living in the shadow of the dinosaurs. When the Chicxulub asteroid wiped out about three quarters of all species, small size, warm bodies and flexible diets helped many little mammals survive. Purgatorius — one of the earliest known primate relatives — appears right after the catastrophe. Its ankle bones show it could rotate its feet to grip branches, and its teeth suited fruit and insects: the first steps toward life in the trees.',
        legacyInYou:
          'Your grasping hands and forward-facing eyes are the legacy of tens of millions of years of primates living in trees — a journey that began with small relatives like Purgatorius.',
      },
      hotspots: {
        meteor: {
          roleLabel: 'CATASTROPHE',
          title: 'The Chicxulub impact',
          hoverTeaser: 'A 10 km asteroid that closed the age of dinosaurs.',
          description:
            "An asteroid about 10 km wide struck what is now Mexico's Yucatán Peninsula, throwing up dust and soot that dimmed the Sun for years. The disaster ended the age of dinosaurs and opened the way for mammals.",
        },
        dinosaur: {
          roleLabel: 'PREDATOR',
          title: 'In the shadow of dinosaurs',
          hoverTeaser: "Tens of millions of nocturnal years honed mammals' hearing and warm fur.",
          description:
            'Before the impact, the ancestors of mammals lived alongside dinosaurs for tens of millions of years. Life at night gave mammals sharp hearing, insulating fur and brains that were large for their body size.',
        },
        burrow: {
          roleLabel: 'SHELTER',
          title: 'Root hollows & seeds',
          hoverTeaser:
            'Root hollows and dry seeds sheltering small survivors through the ash winter.',
          description:
            'As plants withered and large plant-eaters starved, small mammals could shelter in root hollows and live on seeds, insects and leaf litter — the food that remained after the disaster.',
        },
      },
    },
    'stage-04-lucy': {
      chapterName: 'Chapter II: Rising on the savanna',
      speciesName: 'Southern ape (“Lucy”)',
      scientificName: 'Australopithecus afarensis',
      eraName: 'Pliocene Epoch',
      timeAgo: '~3.2 million years ago',
      watermarkText: 'PLIOCENE',
      telemetry: [
        { label: 'AGE', value: '3.2 million years ago' },
        { label: 'BRAIN SIZE', value: '~430 cm³' },
        { label: 'TURNING POINT', value: 'Walking on two legs' },
      ],
      dossier: {
        hookSentence:
          'Before the brain grew large, the legs stood up first — freeing the hands for everything that followed.',
        evolutionStory:
          'As East Africa\'s climate grew drier, forests shrank and gave way to patches of open grassland. Australopithecus afarensis — famous for the "Lucy" skeleton found in Ethiopia in 1974 — had a short, wide pelvis and knees angled under the body, making two-legged walking very efficient. They kept long arms and slightly curved fingers, probably for climbing to feed or to sleep safely. Standing upright let them see farther, catch less of the harsh midday sun and carry food or infants in their hands.',
        legacyInYou:
          'The S-shaped curve of your spine and the springy arches of your feet, which let you walk for hours, are the product of millions of years of upright walking — and Lucy is one of its most famous witnesses.',
      },
      hotspots: {
        savanna: {
          roleLabel: 'HABITAT',
          title: 'Spreading grasslands',
          hoverTeaser: 'Expanding grasslands made walking on two legs far more energy-efficient.',
          description:
            "The uplift of East Africa's Rift Valley changed rainfall, breaking continuous forest into grassland dotted with trees. For travelling between scattered patches of food, walking on two legs used less energy than walking on four.",
        },
        dinofelis: {
          roleLabel: 'PREDATOR',
          title: 'Sabre-toothed cat Dinofelis',
          hoverTeaser: "A jaguar-sized sabre-toothed cat prowling East Africa's forest edges.",
          description:
            'A jaguar-sized cat with flattened, blade-like canines, thought to have hunted primates at the forest edge. Lacking strong fangs or claws, our relatives probably relied on living in groups to keep watch for one another.',
        },
        laetoli_footprints: {
          roleLabel: 'EVIDENCE',
          title: 'The Laetoli footprints',
          hoverTeaser:
            'Volcanic-ash tracks from 3.66 million years ago showing a human-like stride.',
          description:
            'About 3.66 million years ago in Tanzania, a few individuals — most likely Australopithecus afarensis — walked across damp volcanic ash. Their fossil footprints show a heel-first stride with the big toe in line with the others, much like the way we walk.',
        },
      },
    },
    'stage-05-habilis': {
      chapterName: 'Chapter II: Rising on the savanna',
      speciesName: '"Handy man"',
      scientificName: 'Homo habilis',
      eraName: 'Early Pleistocene',
      timeAgo: '~2.1 million years ago',
      watermarkText: 'OLDOWAN',
      telemetry: [
        { label: 'AGE', value: '2.1 million years ago' },
        { label: 'BRAIN SIZE', value: '~610 cm³' },
        { label: 'TURNING POINT', value: 'Deliberate stone toolmaking' },
      ],
      dossier: {
        hookSentence:
          'Striking two stones together made more than a sharp edge — it unlocked the energy that would feed a growing brain.',
        evolutionStory:
          'One of the earliest members of the genus Homo, Homo habilis had a noticeably larger braincase than Australopithecus. Oldowan tools — river cobbles knapped to expose a sharp edge — appear from about 2.6 million years ago, and Homo habilis was among the people who made and used them. Getting a sharp edge meant choosing the right stone and striking it at the right angle. With these tools they could slice meat and crack bones for fatty marrow — precious fuel for a growing brain.',
        legacyInYou:
          'The precision grip between your thumb and fingers, which lets you thread a needle or hold a pen, was refined over millions of years of making and using tools.',
      },
      hotspots: {
        oldowan_tools: {
          roleLabel: 'TOOL',
          title: 'Oldowan stone tools',
          hoverTeaser: "Knapped river cobbles — humanity's earliest sharp cutting edges.",
          description:
            'River cobbles struck a few times to expose a sharp edge. Simple as they look, they were a huge leap: people began making their own "artificial teeth" instead of relying on their bodies alone.',
        },
        bone_marrow: {
          roleLabel: 'FOOD SOURCE',
          title: 'Energy-rich marrow',
          hoverTeaser: 'Cracking bones unlocked rich fatty marrow to fuel a growing brain.',
          description:
            "Once predators had finished the meat, only those who could crack bones with stones could reach the marrow inside, rich in calories and fat — key nourishment for the body's hungriest organ, the brain.",
        },
        giant_hyena: {
          roleLabel: 'PREDATOR',
          title: 'Giant hyenas',
          hoverTeaser: 'Prehistoric giant hyenas competing fiercely for meat on the plains.',
          description:
            'Large ancient hyenas competed fiercely over carcasses on the savanna. Early humans had to work as a team, taking what they needed quickly before rivals arrived.',
        },
      },
    },
    'stage-06-erectus': {
      chapterName: 'Chapter II: Rising on the savanna',
      speciesName: '"Upright man"',
      scientificName: 'Homo erectus',
      eraName: 'Pleistocene Epoch',
      timeAgo: '~1.5 million years ago',
      watermarkText: 'PLEISTOCENE',
      telemetry: [
        { label: 'AGE', value: '1.5 million years ago' },
        { label: 'BRAIN SIZE', value: '~600–1,100 cm³' },
        { label: 'TURNING POINT', value: 'Leaving Africa & taming fire' },
      ],
      dossier: {
        hookSentence:
          'With long, tireless legs, they were among the first people to walk out of Africa and explore the rest of the world.',
        evolutionStory:
          'Homo erectus had body proportions much like ours: long legs, narrow hips and probably less body hair with many sweat glands, helping them walk and run long distances in the heat. By about 1.8 million years ago they had spread beyond Africa — to Georgia, China and the island of Java. Firm evidence of fire use dates to about 1 million years ago; fire meant cooked food, warmth and protection from predators. This was one of the longest-lasting human species, enduring for nearly 2 million years.',
        legacyInYou:
          'Your small teeth and shorter gut, compared with other apes, are partly a legacy of eating processed and cooked food — which freed up more energy for the brain.',
      },
      hotspots: {
        campfire: {
          roleLabel: 'ENERGY',
          title: 'The campfire',
          hoverTeaser:
            'Controlled fire cooked food, warded off predators, and gathered groups at night.',
          description:
            'Fire works like an "external stomach": cooking makes food easier to digest, safer and more nourishing. It also lengthened the evening, giving people a place to gather and bond.',
        },
        acheulean_handaxe: {
          roleLabel: 'TOOL',
          title: 'Acheulean hand axe',
          hoverTeaser: 'Symmetrical teardrop handaxes shaped from a clear mental template.',
          description:
            'A teardrop-shaped tool, carefully shaped on both faces. To make one, the toolmaker had to picture the finished form before the first strike — a sign of planning ahead.',
        },
        out_of_africa: {
          roleLabel: 'SHELTER & MIGRATION',
          title: 'Rock shelters & the journey out of Africa',
          hoverTeaser:
            'Endurance travellers among the first to journey beyond Africa across Eurasia.',
          description:
            'Adaptable and cooperative, Homo erectus left Africa about 1.8 million years ago, leaving traces at Dmanisi (Georgia), in China and on Java (Indonesia).',
        },
      },
    },
    'stage-07-neanderthal': {
      chapterName: 'Chapter II: Rising on the savanna',
      speciesName: 'Neanderthals',
      scientificName: 'Homo neanderthalensis',
      eraName: 'Late Pleistocene',
      timeAgo: '~100,000 years ago',
      watermarkText: 'GLACIAL',
      telemetry: [
        { label: 'AGE', value: '400,000 – 40,000 years ago' },
        { label: 'BRAIN SIZE', value: '~1,450 cm³' },
        { label: 'TURNING POINT', value: 'Caring for others & mastering the cold' },
      ],
      dossier: {
        hookSentence:
          'Neither brutish nor slow — they were powerful survival experts with large brains who cared for one another through the Ice Age.',
        evolutionStory:
          'Evolving in cold Europe and western Asia, Neanderthals had broad chests, sturdy limbs and large nasal cavities. They made wooden spears tipped with stone, used birch-bark tar as glue, prepared animal hides to wrap themselves against the cold, and cared for injured or elderly members for years. As Homo sapiens spread out of Africa, the two groups met and had children together in several places, before Neanderthals disappeared about 40,000 years ago.',
        legacyInYou:
          'If your ancestors lived outside Africa, about 1–2% of your genome comes from Neanderthals — some of those genes influence the immune system and skin.',
      },
      hotspots: {
        glacier: {
          roleLabel: 'CLIMATE EVENT',
          title: 'A harsh Ice Age',
          hoverTeaser: 'Ice-Age cold shaped sturdy, heat-conserving bodies across Eurasia.',
          description:
            'Cold spells lasting tens of thousands of years turned much of Europe into frozen steppe. Survival demanded huge amounts of energy every day and real mastery of staying warm.',
        },
        mammoth: {
          roleLabel: 'PREY',
          title: 'Woolly mammoth',
          hoverTeaser: 'Hunting woolly mammoths demanded close teamwork and careful planning.',
          description:
            'A single mammoth could feed a group for a long time with meat and fat, and provide hide, bone and ivory for many uses. Hunting such giants at close range took courage and tight teamwork.',
        },
        levallois_spear: {
          roleLabel: 'TOOL',
          title: 'Levallois points & animal hides',
          hoverTeaser:
            'Precision stone flaking produced sharp spearheads bound tightly to wooden shafts.',
          description:
            'The Levallois knapping technique produced stone points of a planned shape. Neanderthals also knew how to prepare hides to keep warm in blizzards.',
        },
        cave_shelter: {
          roleLabel: 'SHELTER',
          title: 'A warm cave',
          hoverTeaser:
            'Sheltered caves preserving early evidence of caring for the sick and elderly.',
          description:
            'Caves kept out wind and snow, and they also preserve evidence of compassion: skeletons with severe injuries that had healed, as at Shanidar Cave (Iraq), show that the injured were cared for over long periods.',
        },
      },
    },
    'stage-08-sapiens-early': {
      chapterName: 'Chapter III: The journey of Homo sapiens',
      speciesName: 'Early Homo sapiens',
      scientificName: 'Homo sapiens (Upper Paleolithic)',
      eraName: 'Late Pleistocene',
      timeAgo: '~40,000 years ago',
      watermarkText: 'COGNITIVE',
      telemetry: [
        { label: 'AGE', value: 'Appeared ~300,000 years ago' },
        { label: 'BRAIN SIZE', value: '~1,350 cm³' },
        { label: 'TURNING POINT', value: 'Complex language & symbolic thought' },
      ],
      dossier: {
        hookSentence:
          'What sets us apart is not muscle, but the power to tell stories, imagine, and cooperate even with strangers.',
        evolutionStory:
          'Homo sapiens appeared in Africa about 300,000 years ago. Signs of symbolic thought — engraved ochre, shell beads — built up gradually in Africa, then flourished as people spread across the world. With flexible language they passed on experience, planned complex hunts and bound large communities together through shared beliefs. They painted cave walls, played bone flutes and made jewellery full of meaning.',
        legacyInYou:
          'Whenever a song or a film moves you, or you work with strangers toward a shared goal, you are using the same power of imagination and cooperation that blossomed in this age.',
      },
      hotspots: {
        cave_art: {
          roleLabel: 'CULTURE',
          title: 'Cave paintings',
          hoverTeaser: 'Ochre beasts and hand stencils revealing rich symbolic imagination.',
          description:
            'Wild cattle and horses painted in ochre and charcoal — from Sulawesi (Indonesia, over 45,000 years old) to Lascaux (France, about 17,000 years old) — reveal abstract thinking and a desire to preserve memories.',
        },
        bone_flute: {
          roleLabel: 'TOOLS & ART',
          title: 'Bone flute & sewing needles',
          hoverTeaser: 'Bird-bone flutes and eyed needles marking early music and tailored warmth.',
          description:
            "A flute carved from a vulture's wing bone at Hohle Fels Cave (Germany), more than 35,000 years old, is among the oldest known musical instruments. Bone needles allowed fitted clothing, opening the way to colder lands.",
        },
        hide_tent: {
          roleLabel: 'SHELTER',
          title: 'Shared hide tents',
          hoverTeaser:
            'Hide shelters and trade networks linking communities far beyond one family.',
          description:
            'Camps built from wood or bone frames covered in hides were meeting points for networks that traded fine stone and sea shells across hundreds of kilometres.',
        },
      },
    },
    'stage-09-agriculture': {
      chapterName: 'Chapter III: The journey of Homo sapiens',
      speciesName: 'Settled farmers & the dawn of civilisation',
      scientificName: 'Homo sapiens (Neolithic – early history)',
      eraName: 'Holocene Epoch',
      timeAgo: '~10,000 – 5,000 years ago',
      watermarkText: 'NEOLITHIC',
      telemetry: [
        { label: 'AGE', value: '~10,000 – 5,000 years ago' },
        { label: 'HABITAT', value: 'Fertile river valleys' },
        { label: 'TURNING POINT', value: 'Domestication & the invention of writing' },
      ],
      dossier: {
        hookSentence:
          'When the first seeds were sown and the first marks pressed into clay, people began writing their own history.',
        evolutionStory:
          'As the Ice Age ended and the climate steadied, people in several regions independently domesticated plants and animals: wheat and barley in the Fertile Crescent, rice in the Yangtze basin, millet along the Yellow River, maize in Mesoamerica. Surplus food let populations grow; villages and then cities appeared, along with specialised jobs. To keep track of grain stores and taxes, writing emerged more than 5,000 years ago — and knowledge no longer vanished with each generation.',
        legacyInYou:
          'Your daily meals, the city you live in, its laws and every word you are reading now are built on the foundations laid by the shift to farming.',
      },
      hotspots: {
        wheat_field: {
          roleLabel: 'FOOD',
          title: 'Grain fields & livestock',
          hoverTeaser:
            'Farming grain and herding livestock fed rapidly growing settled communities.',
          description:
            'Saving seeds that did not fall from the stalk, and taming sheep, goats, cattle and pigs, turned a small plot of land into food for thousands of people.',
        },
        cuneiform_tablet: {
          roleLabel: 'CULTURE',
          title: 'Cuneiform clay tablets',
          hoverTeaser: 'Early wedge-shaped script pressed into clay let knowledge outlive memory.',
          description:
            'Born in Mesopotamia around 3200 BCE, clay tablets were first used for accounts, then grew into a home for literature, mathematics and astronomy.',
        },
        mudbrick_house: {
          roleLabel: 'SHELTER',
          title: 'Mud-brick houses & granaries',
          hoverTeaser:
            'Mudbrick homes and granaries laid the groundwork for villages and early cities.',
          description:
            'Permanent homes created the idea of a "home town" and lasting property, laying the first bricks of the ancient cities.',
        },
      },
    },
    'stage-10-industrial': {
      chapterName: 'Chapter III: The journey of Homo sapiens',
      speciesName: 'Machines & the growth of cities',
      scientificName: 'Homo sapiens (Industrial Age)',
      eraName: 'Holocene Epoch',
      timeAgo: '18th – 19th centuries',
      watermarkText: 'INDUSTRIAL',
      telemetry: [
        { label: 'AGE', value: '~1760 – 1900' },
        { label: 'ENERGY', value: 'Coal, steam & electricity' },
        { label: 'TURNING POINT', value: 'Mechanisation & mass production' },
      ],
      dossier: {
        hookSentence:
          'People unlocked energy stored underground for hundreds of millions of years, and made machine power the engine of the whole planet.',
        evolutionStory:
          "In roughly two centuries, steam engines, railways and electricity changed life in many parts of the world more deeply than the thousands of years before. Machines took over much muscle work, medicine and public sanitation pushed back disease so lifespans rose sharply, and steam-powered presses put books and newspapers in millions of hands. But this was also when the activity of a single species began to noticeably change the makeup of Earth's atmosphere.",
        legacyInYou:
          'Life timed to the minute, high-speed transport networks and the electricity that lights your home all trace back to this revolution.',
      },
      hotspots: {
        steam_engine: {
          roleLabel: 'GAME-CHANGING TOOL',
          title: 'Steam engines & railways',
          hoverTeaser: 'Steam power broke free from the limits of muscle, wind, and flowing water.',
          description:
            'For the first time, land travel no longer depended on human or horse power; journeys between cities shrank from days to hours.',
        },
        smokestack: {
          roleLabel: 'ENVIRONMENT',
          title: 'Smokestacks & a changing atmosphere',
          hoverTeaser:
            "Coal smokestacks signalled an era when humanity began reshaping Earth's climate.",
          description:
            'Burning coal, oil and gas releases vast amounts of greenhouse gases that had been locked away since ancient times, creating the greatest climate challenge of the 21st century.',
        },
        press_and_light: {
          roleLabel: 'KNOWLEDGE & DAILY LIFE',
          title: 'Steam presses & electric light',
          hoverTeaser: 'Steam presses and electric light spread knowledge day and night worldwide.',
          description:
            'Cheap books and newspapers helped more people read than ever before, and the electric light bulb kept cities glowing after dark.',
        },
      },
    },
    'stage-11-digital': {
      chapterName: 'Chapter III: The journey of Homo sapiens',
      speciesName: 'Modern humans & the digital age',
      scientificName: 'Homo sapiens (21st century)',
      eraName: 'The present',
      timeAgo: '20th century – today',
      watermarkText: 'ANTHROPOCENE',
      telemetry: [
        { label: 'AGE', value: '20th century – today' },
        { label: 'CONNECTIVITY', value: 'A global web of knowledge & artificial intelligence' },
        { label: 'TURNING POINT', value: 'Microchips & spaceflight' },
      ],
      dossier: {
        hookSentence:
          'From a roughly knapped stone to a microchip holding billions of transistors — human minds now link up in a web that wraps the Earth.',
        evolutionStory:
          'In just a few decades, humanity has etched billions of tiny switches onto slices of silicon, connected billions of people through the Internet, read the complete human genome (finished in 2003) and created artificial intelligence. At the crossroads of the 21st century, the greatest challenge for Homo sapiens is no longer surviving predators, but using our own intelligence to live in balance with nature and reach beyond our home planet.',
        legacyInYou:
          'You are the next chapter of this 500-million-year journey — every choice you make today helps shape the future of humanity and the Earth.',
      },
      hotspots: {
        microchip: {
          roleLabel: 'TOOL',
          title: 'Microchips & artificial intelligence',
          hoverTeaser: 'Billions of switches on silicon extending the reach of human thought.',
          description:
            "If stone tools extended our hands, computers and artificial intelligence are extending the brain's power to analyse, create and solve complex problems.",
        },
        green_city: {
          roleLabel: 'SHELTER',
          title: 'Green cities & renewable energy',
          hoverTeaser: 'Biophilic design, wind, and solar power striving for balance with nature.',
          description:
            'Solar power, wind power and ecological architecture mark the effort to move from exploiting nature to thriving alongside it.',
        },
        rocket_telescope: {
          roleLabel: 'ASPIRATION',
          title: 'Rockets & space telescopes',
          hoverTeaser: 'Eyes launched into deep space to trace where we ourselves came from.',
          description:
            'For the first time in the history of life on Earth, a species has sent "eyes" out into the cosmos to learn where it came from.',
        },
      },
    },
  },
  map: {
    title: 'Evolution map',
    intro:
      'Evolution is not a ladder climbing upward but a tree with many branches. The eleven exhibits you visited represent major turning points — not a single chain of ancestors. Some branches of our family lived alongside our ancestors, then faded away.',
    legendExhibit: 'Exhibit',
    legendBranch: 'Related branch',
    legendCurrent: 'You are here',
    footnote: 'Dates are scientific estimates and may change as new discoveries are made.',
    branches: {
      paranthropus: {
        name: 'Paranthropus boisei',
        scientificName: 'Paranthropus boisei',
        periodLabel: '~2.3 – 1.2 million years ago',
        summary:
          'The "Nutcracker Man", with huge jaws and molars for chewing tough food. It lived alongside early Homo in East Africa, then died out — a side branch, not our ancestor.',
      },
      heidelbergensis: {
        name: 'Homo heidelbergensis',
        scientificName: 'Homo heidelbergensis',
        periodLabel: '~700,000 – 200,000 years ago',
        summary:
          'Possibly close to the common ancestor of Neanderthals and Homo sapiens; scientists still debate exactly where this group belongs.',
      },
      naledi: {
        name: 'Homo naledi',
        scientificName: 'Homo naledi',
        periodLabel: '~335,000 – 236,000 years ago',
        summary:
          'Found deep in a South African cave system; small-brained, yet alive at the same time as early Homo sapiens — proof that evolution does not run in a straight line.',
      },
      denisovan: {
        name: 'Denisovans',
        periodLabel: '~400,000 – 50,000 years ago',
        summary:
          'A "sister" group of the Neanderthals in Asia, known mostly from DNA in a finger bone. Their genes survive in many people of Island Southeast Asia and Papua, and help Tibetans live at high altitude.',
      },
      floresiensis: {
        name: 'Homo floresiensis',
        scientificName: 'Homo floresiensis',
        periodLabel: '~100,000 – 50,000 years ago',
        summary:
          'The "Hobbit", about 1 metre tall, from the island of Flores (Indonesia) — a small human lineage that lived in island isolation for a very long time.',
      },
    },
  },
};
