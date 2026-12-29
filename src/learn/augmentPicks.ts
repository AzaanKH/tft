import type { Path } from './openings';

export type Kind = 'items' | 'econ' | 'combat';
/**
 * The augments TFT Academy lists on each comp's page, in its order, by the game's own ids, and the kinds it puts first.
 * Patch 19.2b, read December 29, 2026. Match history has no augments, so ranked games can't check these.
 */
export const augmentPicks: Partial<Record<Path, { page: string; first: Kind[]; picks: string[] }>> = {
  qiyana: { page: 'samira-qiyana', first: ['items', 'econ', 'combat'], picks: ['DA_Renegade19_HighRolling', 'DA_TradeSector', 'DA_SoloPlate', 'DA_19_RenegadeCirclet', 'DA_19_RenegadeCrown', 'DA_AllThatShimmers', 'DA_RadiantRelic', 'DA_HeroicGrabBag'] },
  draven: { page: 'draven-kaisa', first: ['items', 'econ', 'combat'], picks: ['DA_AllThatShimmers', 'DA_ShimmerscaleEssence', 'DA_SwordOverflow', 'DA_ChampDeliveryPlus', 'DA_FocusedFire', 'DA_SoloPlate', 'DA_LegionOfThrees', 'DA_LivingForge'] },
  jax: { page: 'jaxdd', first: ['items', 'econ', 'combat'], picks: ['DA_PortableForge', 'DA_LivingForge', 'DA_ForgedInStrength', 'DA_HeroicGrabBag', 'DA_SubmitToThePit', 'DA_BoxingLessons', 'DA_ThreeFourTime', 'DA_CookingPot'] },
  kayle: { page: 'jazz-pentakill', first: ['items', 'econ'], picks: ['DA_LuckyGlovesPlus', 'DA_BandOfThievesIIPlus', 'DA_Staffsmith', 'DA_BandOfThievesIIPlusPlus', 'DA_Ascension', 'DA_SpeedyDoubleKill', 'DA_ShimmerscaleEssence', 'DA_TacticiansKitchen'] },
  vayne: { page: 'vayne-graves', first: ['econ', 'items', 'combat'], picks: ['DA_GildedSteel', 'DA_BodyguardTraining', 'DA_Ascension', 'DA_FocusedFire', 'DA_CyberneticImplants_Gold', 'DA_ThatsThatEspresso', 'DA_BuriedTreasuresIII', 'DA_CheatCode'] },
  ashe: { page: 'ashe-lulu', first: ['items', 'econ', 'combat'], picks: ['DA_Swiftstriker19_DeathByAThousandCuts', 'DA_TradeSector', 'DA_CyberneticUplink_Gold', 'DA_AllThatShimmers', 'DA_PrismaticTicket', 'DA_SoloPlate', 'DA_CarveAPath', 'DA_FlowingTears'] },
  ahri: { page: 'ahri-yuumi', first: ['econ', 'items'], picks: ['DA_GlassCannon_Gold', 'DA_Staffsmith', 'DA_CasterApprentice', 'DA_CyberneticUplink_Gold', 'DA_CommerceCore', 'DA_WandOverflow', 'DA_CryMeARiver', 'DA_HoldTheLine'] },
  ionic: { page: 'ionic-spark', first: ['econ', 'items', 'combat'], picks: ['DA_IonicSpark19_LightUpTheSky', 'DA_VerticalityII', 'DA_AllThatShimmers', 'DA_BuriedTreasuresIII', 'DA_SpreadingRootsPlus', 'DA_SpiritOfRedemption', 'DA_IonicSpark19_OurHeartsAligned', 'DA_19_IonicSparkCrown'] },
  jinx: { page: 'ionic-spazz', first: ['econ', 'items', 'combat'], picks: ['DA_ClutteredMind', 'DA_PatientStudy', 'DA_AllThatShimmers', 'DA_DuoQueue', 'DA_BuriedTreasuresIII', 'DA_EpicRolldown', 'DA_CommerceCore', 'DA_TraitLadder'] },
  beach: { page: 'beach-rock', first: ['econ', 'items', 'combat'], picks: ['DA_EpicRolldown', 'DA_BodyguardTraining', 'DA_19_OceanSongCrown', 'DA_Staffsmith', 'DA_DuoQueue', 'DA_GildedSteel', 'DA_BaronsLair', 'DA_PortableForge'] },
  sona: { page: 'sona-max-cap', first: ['econ', 'items', 'combat'], picks: ['DA_MaxBuild', 'DA_OneBuffTwoBuff', 'DA_LevelUp', 'DA_LateGameSpecialist', 'DA_UpwardMobility', 'DA_LateGameScaling', 'DA_19_PyramidScheme'] },
  kdaReroll: { page: 'kda-reroll', first: ['items', 'econ', 'combat'], picks: ['DA_DeadlierCaps', 'DA_PrismaticTicket', 'DA_PandorasBench', 'DA_KDA19_StarPower', 'DA_ChaliceOfPowerAugment', 'DA_Staffsmith', 'DA_StaffSmith1', 'DA_NoScoutNoPivot'] },
  hyperpop: { page: 'hyperpop-reroll', first: ['econ', 'items', 'combat'], picks: ['DA_Glitterbomb19_RerollExe', 'DA_CasterApprentice', 'DA_PrismaticTicket', 'DA_StaffSmith1', 'DA_Staffsmith', 'DA_SoloPlate', 'DA_EarlyLearnings', 'DA_NoScoutNoPivot'] },
  guFeng: { page: 'gu-feng', first: ['items', 'econ', 'combat'], picks: ['DA_Heavenscale19_TheImmortalJourney', 'DA_AllThatShimmers', 'DA_BodyguardTraining', 'DA_EpicRolldown', 'DA_AdvancedLoanPlus', 'DA_AugmentedPower', 'DA_BoosterPackPlusPlus', 'DA_SwordOverflow'] },
  aurora: { page: 'backstage-access', first: ['items', 'econ', 'combat'], picks: ['DA_PromisedProtection', 'DA_CyberneticUplink_Gold', 'DA_GlassCannon_Silver', 'DA_GlassCannon_Gold', 'DA_BuriedTreasuresIII', 'DA_CommerceCore', 'DA_WandOverflow', 'DA_PandorasItemsIIPlus'] },
  kda15: { page: 'firestarter', first: ['econ', 'items'], picks: ['DA_19_KDACrown', 'DA_GlassCannon_Gold', 'DA_Staffsmith', 'DA_CasterApprentice', 'DA_VerticalityIII', 'DA_CyberneticUplink_Gold', 'DA_TradeSector', 'DA_CommerceCore'] },
  alune: { page: 'malzahar-prodigy', first: ['econ', 'items', 'combat'], picks: ['DA_StaffSmith1', 'DA_Staffsmith', 'DA_CookingPot', 'DA_DeadlierCaps', 'DA_WandOverflow', 'DA_ChaliceOfPowerAugment', 'DA_SoloPlate', 'DA_HeroicGrabBagPlusPlus'] },
  classicalJazz: { page: 'jhin-flex', first: ['econ', 'items', 'combat'], picks: ['DA_SwordSmith1', 'DA_Swordsmith', 'DA_SwordOverflow', 'DA_19_VirtuososCirclet', 'DA_Classical19_CombatAugment', 'DA_EpicRolldown', 'DA_DeadlierBlades', 'DA_FocusedFire'] },
  slayer: { page: 'slayer-viego', first: ['items', 'econ', 'combat'], picks: ['DA_FocusedFire', 'DA_HeroicGrabBag', 'DA_GroupHugII', 'DA_InfinityProtection', 'DA_ComebackStory', 'DA_Swordsmith', 'DA_SwordOverflow', 'DA_CyberneticImplants_Gold'] },
  ezreal: { page: 'lucian-ez', first: ['items', 'econ', 'combat'], picks: ['DA_CarveAPath', 'DA_DeadlierBlades', 'DA_PrismaticTicket', 'DA_AllThatShimmers', 'DA_Swordsmith', 'DA_SwordOverflow', 'DA_Augment19_Heartsteel_SmallSquad'] },
};
export const guidePage = (page: string) => `https://tftacademy.com/tierlist/comps/set-19-${page}`;
