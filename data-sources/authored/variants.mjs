// Authored exercise variants: genuine gym variations (equipment, grip, stance, position) that the
// public-domain dataset and the original library don't cover. Written for this app.
// id|name|primary|secondary|type|equipmentIds|category|movement|kind|level|cue|aliases(;)
export const ROWS = `
pl-chest-press|Chest press (plate-loaded)|chest|triceps,front-delts|machine|pl-chest-press|push|push,compound|strength|b|press|Hammer chest press;Iso-lateral chest press
pl-incline-chest-press|Incline chest press (plate-loaded)|chest,front-delts|triceps|machine|pl-incline-press|push|push,compound|strength|b|inclinepress|Incline bench press (plate loaded machine);Iso-lateral incline press;Incline press (plate-loaded machine)
pl-decline-chest-press|Decline chest press (plate-loaded)|chest|triceps|machine|pl-decline-press|push|push,compound|strength|b|press|Iso-lateral decline press
pl-wide-chest-press|Wide chest press (plate-loaded)|chest|front-delts,triceps|machine|pl-wide-chest-press|push|push,compound|strength|b|press|
single-arm-chest-press-machine|Single-arm chest press (machine)|chest|triceps,front-delts|machine|chest-press-machine,pl-chest-press|push|push,compound|strength|b|press|Single arm chest press (machine);One-arm machine chest press
converging-chest-press|Converging chest press (machine)|chest|triceps,front-delts|machine|converging-chest-press|push|push,compound|strength|b|press|
single-arm-incline-press-machine|Single-arm incline press (machine)|chest,front-delts|triceps|machine|pl-incline-press,incline-chest-press-machine|push|push,compound|strength|i|inclinepress|
seated-cable-chest-press|Seated chest press (cable)|chest|triceps,front-delts|cable|functional-trainer,adjustable-bench,single-d-handle|push|push,compound|strength|b|press|
standing-cable-chest-press|Standing chest press (cable)|chest|triceps,front-delts,abs|cable|functional-trainer,cable-crossover,single-d-handle|push|push,compound|strength|i|press|
single-arm-cable-chest-press|Single-arm chest press (cable)|chest|triceps,obliques|cable|functional-trainer,single-d-handle|push|push,compound|strength|i|press|
incline-cable-press|Incline press (cable)|chest,front-delts|triceps|cable|functional-trainer,adjustable-bench,single-d-handle|push|push,compound|strength|i|inclinepress|
single-arm-cable-fly|Single-arm chest fly (cable)|chest|front-delts|cable|cable-crossover,functional-trainer,single-d-handle|push|push,isolation|strength|b|fly|Single arm chest fly;One-arm cable fly
low-to-high-cable-fly|Low-to-high cable fly|chest|front-delts|cable|cable-crossover,single-d-handle|push|push,isolation|strength|b|fly|Upper chest cable fly
high-to-low-cable-fly|High-to-low cable fly|chest|front-delts|cable|cable-crossover,single-d-handle|push|push,isolation|strength|b|fly|Cable crossover (high pulley)
seated-cable-fly|Seated cable fly|chest|front-delts|cable|functional-trainer,adjustable-bench,single-d-handle|push|push,isolation|strength|b|fly|
incline-cable-fly|Incline fly (cable)|chest|front-delts|cable|functional-trainer,adjustable-bench,single-d-handle|push|push,isolation|strength|i|fly|
single-arm-pec-deck|Single-arm pec deck|chest|front-delts|machine|pec-deck-machine|push|push,isolation|strength|b|fly|Single arm machine fly
chest-fly-machine|Chest fly (machine, dedicated)|chest|front-delts|machine|chest-fly-machine|push|push,isolation|strength|b|fly|
paused-bench-press|Paused bench press|chest|triceps,front-delts|barbell|olympic-barbell,olympic-flat-bench|push|push,compound|powerlifting|i|benchvar|Competition pause bench
spoto-press|Spoto press|chest|triceps,front-delts|barbell|olympic-barbell,olympic-flat-bench|push|push,compound|powerlifting|a|benchvar|
pin-press|Pin press (bench)|chest,triceps|front-delts|barbell|olympic-barbell,power-rack,flat-bench|push|push,compound|powerlifting|a|benchvar|Dead bench
board-press|Board press|triceps,chest|front-delts|barbell|olympic-barbell,olympic-flat-bench,bench-blocks|push|push,compound|powerlifting|a|benchvar|
larsen-press|Larsen press|chest|triceps,front-delts|barbell|olympic-barbell,olympic-flat-bench|push|push,compound|powerlifting|a|benchvar|Feet-up bench (legs extended)
feet-up-bench-press|Feet-up bench press|chest|triceps,front-delts,abs|barbell|olympic-barbell,olympic-flat-bench|push|push,compound|strength|i|benchvar|
low-incline-db-press|Low-incline press (dumbbell)|chest|front-delts,triceps|dumbbell|fixed-dumbbells,adjustable-bench|push|push,compound|strength|b|inclinepress|15° incline dumbbell press
neutral-incline-db-press|Incline press (dumbbell, neutral grip)|chest,front-delts|triceps|dumbbell|fixed-dumbbells,adjustable-bench|push|push,compound|strength|b|inclinepress|
smith-decline-press|Decline press (Smith machine)|chest|triceps|smith|smith-machine,decline-bench|push|push,compound|strength|i|benchvar|
smith-close-grip-incline|Close-grip incline press (Smith machine)|chest,triceps|front-delts|smith|smith-machine,adjustable-bench|push|push,compound|strength|i|benchvar|
db-squeeze-press|Squeeze press (dumbbell)|chest|triceps|dumbbell|fixed-dumbbells,flat-bench|push|push,compound|strength|b|press|Crush press
archer-push-up|Archer push-up|chest|triceps,front-delts|bodyweight|floor|push|push,compound|strength|a|pushup|
deficit-push-up|Deficit push-up|chest|triceps,front-delts|bodyweight|push-up-handles,parallettes|push|push,compound|strength|i|pushup|
ring-push-up|Ring push-up|chest|triceps,front-delts,abs|bodyweight|gym-rings|push|push,compound|strength|i|pushup|
weighted-push-up|Weighted push-up|chest|triceps,front-delts|bodyweight|weight-vest,iron-plates|push|push,compound|strength|i|pushup|
knee-push-up|Push-up (on knees)|chest|triceps,front-delts|bodyweight|floor|push|push,compound|strength|b|pushup|Kneeling push-up
pseudo-planche-push-up|Pseudo planche push-up|chest,front-delts|triceps,abs|bodyweight|floor,parallettes|push|push,compound|strength|a|pushup|
hindu-push-up|Hindu push-up|chest,front-delts|triceps,lower-back|bodyweight|floor|push|push,compound|strength|i|pushup|
banded-push-up|Push-up (banded)|chest|triceps,front-delts|band|loop-band|push|push,compound|strength|i|pushup|
ring-dip|Ring dip|chest,triceps|front-delts|bodyweight|gym-rings|push|push,compound|strength|a|dip|
straight-bar-dip|Straight bar dip|chest,triceps|front-delts|bodyweight|pull-up-bar|push|push,compound|strength|a|dip|
assisted-dip-machine|Dip (assisted machine)|chest,triceps|front-delts|machine|assisted-pullup-machine|push|push,compound|strength|b|dip|
pl-seated-dip|Seated dip (plate-loaded)|triceps|chest,front-delts|machine|pl-dip|push|push,compound|strength|b|dip|
standing-machine-lateral-raise|Standing lateral raise (machine)|side-delts||machine|standing-lateral-machine|push|push,isolation|strength|b|lateral|Standing machine lat raise;Standing machine lateral raise
single-arm-standing-machine-lateral|Single-arm lateral raise (standing machine)|side-delts||machine|standing-lateral-machine|push|push,isolation|strength|b|lateral|Single arm lateral raise (standing machine)
single-arm-seated-machine-lateral|Single-arm lateral raise (seated machine)|side-delts||machine|lateral-raise-machine|push|push,isolation|strength|b|lateral|
pl-lateral-raise|Lateral raise (plate-loaded)|side-delts||machine|pl-lateral-raise|push|push,isolation|strength|b|lateral|
lean-away-db-lateral-raise|Lean-away lateral raise (dumbbell)|side-delts||dumbbell|fixed-dumbbells|push|push,isolation|strength|i|lateral|
cable-y-raise|Y-raise (cable)|side-delts|traps,rear-delts|cable|cable-crossover,single-d-handle|push|push,isolation|strength|i|lateral|
behind-back-cable-lateral|Behind-the-back lateral raise (cable)|side-delts||cable|single-cable-column,single-d-handle|push|push,isolation|strength|i|lateral|
cross-body-cable-lateral|Cross-body lateral raise (cable)|side-delts||cable|cable-crossover,single-d-handle|push|push,isolation|strength|i|lateral|
band-lateral-raise|Lateral raise (band)|side-delts||band|tube-band,loop-band|push|push,isolation|strength|b|lateral|
lying-incline-lateral-raise|Incline lateral raise (dumbbell)|side-delts||dumbbell|fixed-dumbbells,adjustable-bench|push|push,isolation|strength|i|lateral|Chest-supported lateral raise
seated-db-lateral-raise-single|Single-arm lateral raise (dumbbell)|side-delts||dumbbell|fixed-dumbbells|push|push,isolation|strength|b|lateral|
lateral-raise-cable-machine|Lateral raise (cable machine)|side-delts||machine|lateral-raise-cable-machine|push|push,isolation|strength|b|lateral|
pl-shoulder-press|Shoulder press (plate-loaded)|front-delts|triceps,side-delts|machine|pl-shoulder-press|push|push,compound|strength|b|ohp|Iso-lateral shoulder press
single-arm-shoulder-press-machine|Single-arm shoulder press (machine)|front-delts|triceps,side-delts|machine|shoulder-press-machine,pl-shoulder-press|push|push,compound|strength|b|ohp|
converging-shoulder-press|Converging shoulder press (machine)|front-delts|triceps,side-delts|machine|converging-shoulder-press|push|push,compound|strength|b|ohp|
half-kneeling-landmine-press|Half-kneeling landmine press|front-delts,chest|triceps,abs|barbell|landmine,olympic-barbell|push|push,compound|strength|i|ohp|
z-press-barbell|Z press (barbell)|front-delts|triceps,side-delts,abs|barbell|olympic-barbell,power-rack|push|push,compound|strength|a|ohp|
z-press-dumbbell|Z press (dumbbell)|front-delts|triceps,side-delts,abs|dumbbell|fixed-dumbbells|push|push,compound|strength|i|ohp|
smith-seated-shoulder-press|Seated shoulder press (Smith machine)|front-delts|triceps,side-delts|smith|smith-machine,utility-bench|push|push,compound|strength|b|ohp|
kb-bottoms-up-press|Bottoms-up press (kettlebell)|front-delts|triceps,forearms,abs|kettlebell|cast-kettlebell|push|push,compound|strength|a|ohp|
viking-press|Viking press|front-delts|triceps,side-delts,traps|barbell|viking-press,landmine|push|push,compound|strongman|i|ohp|
bradford-press|Bradford press|front-delts,side-delts|triceps|barbell|olympic-barbell,power-rack|push|push,compound|strength|a|ohp|
cable-shoulder-press|Shoulder press (cable)|front-delts|triceps,side-delts|cable|functional-trainer,utility-bench,single-d-handle|push|push,compound|strength|i|ohp|
single-arm-db-shoulder-press-standing|Standing single-arm press (dumbbell)|front-delts|triceps,obliques|dumbbell|fixed-dumbbells|push|push,compound|strength|i|ohp|
jammer-press|Jammer press|front-delts,chest|triceps,quads|machine|ground-base-jammer|push|push,compound|conditioning|i|ohp|
reverse-cable-crossover|Reverse cable crossover|rear-delts|upper-back|cable|cable-crossover|pull|pull,isolation|strength|i|rear|Cable reverse fly
single-arm-reverse-fly-machine|Single-arm reverse fly (machine)|rear-delts|upper-back|machine|pec-deck-machine,rear-delt-machine|pull|pull,isolation|strength|b|rear|Single arm reverse fly (machine)
db-rear-delt-row|Rear delt row (dumbbell)|rear-delts|upper-back,biceps|dumbbell|fixed-dumbbells,flat-bench|pull|pull,compound|strength|i|row|
cable-rear-delt-row|Rear delt row (cable, rope)|rear-delts|upper-back,biceps|cable|seated-row-station,rope-attachment|pull|pull,compound|strength|i|row|
chest-supported-rear-fly|Chest-supported rear delt fly (dumbbell)|rear-delts|upper-back|dumbbell|fixed-dumbbells,adjustable-bench|pull|pull,isolation|strength|b|rear|
band-face-pull|Face pull (band)|rear-delts|upper-back,traps|band|loop-band,tube-band|pull|pull,isolation|strength|b|band|
kneeling-face-pull|Half-kneeling face pull (cable)|rear-delts|upper-back,traps|cable|single-cable-column,rope-attachment|pull|pull,isolation|strength|b|rear|
lying-face-pull|Lying face pull (cable)|rear-delts|upper-back|cable|single-cable-column,rope-attachment,flat-bench|pull|pull,isolation|strength|i|rear|
rear-delt-machine-row|Rear delt row (machine)|rear-delts|upper-back|machine|pl-chin-dip-row,seated-row-machine|pull|pull,compound|strength|b|rowsupported|
barbell-front-raise|Front raise (barbell)|front-delts||barbell|olympic-barbell,fixed-barbell|push|push,isolation|strength|b|front|
band-front-raise|Front raise (band)|front-delts||band|tube-band,loop-band|push|push,isolation|strength|b|front|
single-arm-cable-front-raise|Single-arm front raise (cable)|front-delts||cable|single-cable-column,single-d-handle|push|push,isolation|strength|b|front|
smith-upright-row|Upright row (Smith machine)|side-delts,traps|biceps|smith|smith-machine|pull|pull,compound|strength|i|row|
ez-upright-row|Upright row (EZ bar)|side-delts,traps|biceps|ez-bar|ez-curl-bar|pull|pull,compound|strength|i|row|
neutral-lat-pulldown|Lat pulldown (neutral grip)|lats|biceps,upper-back|cable|lat-pulldown-station,neutral-lat-bar|pull|pull,compound|strength|b|pulldown|Parallel-grip pulldown
underhand-lat-pulldown|Lat pulldown (underhand grip)|lats,biceps|upper-back|cable|lat-pulldown-station,lat-bar|pull|pull,compound|strength|b|pulldown|Reverse-grip pulldown;Supinated pulldown
kneeling-single-arm-pulldown|Half-kneeling single-arm pulldown|lats|biceps|cable|single-cable-column,single-d-handle|pull|pull,compound|strength|b|pulldown|
pl-pulldown|Pulldown (plate-loaded)|lats|biceps,upper-back|machine|pl-pulldown|pull|pull,compound|strength|b|pulldown|Iso-lateral front pulldown
lat-pulldown-machine|Lat pulldown (machine, lever arms)|lats|biceps,upper-back|machine|lat-pulldown-machine|pull|pull,compound|strength|b|pulldown|
rope-lat-pulldown|Lat pulldown (rope)|lats|biceps|cable|lat-pulldown-station,rope-attachment|pull|pull,compound|strength|b|pulldown|
wide-neutral-pulldown|Lat pulldown (wide neutral grip)|lats|upper-back,biceps|cable|lat-pulldown-station,wide-neutral-handle|pull|pull,compound|strength|b|pulldown|
dual-handle-pulldown|Lat pulldown (independent handles)|lats|biceps,upper-back|cable|bilateral-pulldown-cable,single-d-handle|pull|pull,compound|strength|b|pulldown|
single-arm-pl-pulldown|Single-arm pulldown (plate-loaded)|lats|biceps|machine|pl-pulldown|pull|pull,compound|strength|b|pulldown|
pl-low-row|Low row (plate-loaded)|lats,upper-back|biceps,rear-delts|machine|pl-low-row|pull|pull,compound|strength|b|row|Low row (plate loaded machine);Iso-lateral low row
pl-high-row|High row (plate-loaded)|lats,upper-back|biceps,rear-delts|machine|pl-high-row|pull|pull,compound|strength|b|row|Iso-lateral high row
pl-iso-row|Iso-lateral row (plate-loaded)|upper-back,lats|biceps,rear-delts|machine|pl-iso-row|pull|pull,compound|strength|b|rowsupported|
chest-supported-machine-row|Seated row (machine, chest pad)|upper-back,lats|biceps,rear-delts|machine|seated-row-machine,pl-dy-row|pull|pull,compound|strength|b|rowsupported|Machine row
single-arm-machine-row|Single-arm row (machine)|lats,upper-back|biceps|machine|seated-row-machine,pl-iso-row|pull|pull,compound|strength|b|rowsupported|
converging-row|Converging row (machine)|upper-back,lats|biceps|machine|converging-row|pull|pull,compound|strength|b|rowsupported|
wide-grip-cable-row|Seated cable row (wide grip)|upper-back|rear-delts,biceps|cable|seated-row-station,lat-bar|pull|pull,compound|strength|b|row|
rope-cable-row|Seated cable row (rope)|upper-back|rear-delts,biceps|cable|seated-row-station,rope-attachment|pull|pull,compound|strength|b|row|
meadows-row|Meadows row|lats,upper-back|biceps,rear-delts,forearms|barbell|landmine,olympic-barbell|pull|pull,compound|strength|i|row|
kroc-row|Kroc row|lats,upper-back|biceps,forearms|dumbbell|fixed-dumbbells,flat-bench|pull|pull,compound|strength|a|row|
seal-row-barbell|Seal row (barbell)|upper-back,lats|biceps,rear-delts|barbell|olympic-barbell,seal-row-bench|pull|pull,compound|strength|i|rowsupported|
seal-row-dumbbell|Seal row (dumbbell)|upper-back,lats|biceps,rear-delts|dumbbell|fixed-dumbbells,seal-row-bench|pull|pull,compound|strength|i|rowsupported|
chest-supported-t-bar|T-bar row (chest-supported)|upper-back,lats|biceps,rear-delts|machine|chest-supported-t-bar|pull|pull,compound|strength|b|rowsupported|
helms-row|Helms row (dumbbell)|upper-back|rear-delts,biceps|dumbbell|fixed-dumbbells,adjustable-bench|pull|pull,compound|strength|i|row|
yates-row|Underhand row (barbell)|lats,upper-back|biceps|barbell|olympic-barbell|pull|pull,compound|strength|i|row|Yates row;Reverse-grip barbell row
smith-row|Row (Smith machine)|upper-back,lats|biceps|smith|smith-machine|pull|pull,compound|strength|i|row|
landmine-row|Landmine row (two-handed)|upper-back,lats|biceps|barbell|landmine,olympic-barbell,close-grip-row-handle|pull|pull,compound|strength|i|row|
feet-elevated-inverted-row|Inverted row (feet elevated)|upper-back,lats|biceps,rear-delts|bodyweight|power-rack,flat-bench|pull|pull,compound|strength|i|row|
ring-row|Ring row|upper-back,lats|biceps,rear-delts|bodyweight|gym-rings|pull|pull,compound|strength|b|suspension|
standing-single-arm-cable-row|Standing single-arm row (cable)|lats,upper-back|biceps,obliques|cable|single-cable-column,single-d-handle|pull|pull,compound|strength|b|row|
kb-gorilla-row|Gorilla row (kettlebell)|upper-back,lats|biceps,abs|kettlebell|cast-kettlebell|pull|pull,compound|strength|i|row|
neutral-grip-pull-up|Pull-up (neutral grip)|lats|biceps,upper-back|bodyweight|pull-up-bar|pull|pull,compound|strength|i|pullup|Parallel-grip pull-up
wide-grip-pull-up|Pull-up (wide grip)|lats|upper-back,biceps|bodyweight|pull-up-bar|pull|pull,compound|strength|i|pullup|
commando-pull-up|Commando pull-up|lats,biceps|upper-back,obliques|bodyweight|pull-up-bar|pull|pull,compound|strength|a|pullup|
l-sit-pull-up|L-sit pull-up|lats|abs,biceps|bodyweight|pull-up-bar|pull|pull,compound|strength|a|pullup|
archer-pull-up|Archer pull-up|lats|biceps,upper-back|bodyweight|pull-up-bar|pull|pull,compound|strength|a|pullup|
negative-pull-up|Pull-up (negatives only)|lats|biceps,upper-back|bodyweight|pull-up-bar,plyo-box|pull|pull,compound|strength|b|pullup|Eccentric pull-up
band-assisted-pull-up|Pull-up (band-assisted)|lats|biceps,upper-back|band|pull-up-bar,pull-up-assist-band|pull|pull,compound|strength|b|pullup|
scapular-pull-up|Scapular pull-up|lats,traps|upper-back|bodyweight|pull-up-bar|pull|pull,isolation|strength|b|pullup|Scap pull
ring-pull-up|Pull-up (rings)|lats|biceps,upper-back|bodyweight|gym-rings|pull|pull,compound|strength|a|pullup|
bar-muscle-up|Muscle-up (bar)|lats,chest|triceps,biceps|bodyweight|pull-up-bar|pull|pull,push,compound|strength|a|pullup|
ring-muscle-up|Muscle-up (rings)|lats,chest|triceps,biceps,abs|bodyweight|gym-rings|pull|pull,push,compound|strength|a|pullup|
assisted-chin-up|Chin-up (assisted machine)|lats,biceps|upper-back|machine|assisted-pullup-machine|pull|pull,compound|strength|b|pullup|
weighted-chin-up|Weighted chin-up|lats,biceps|upper-back|bodyweight|pull-up-bar,dip-belt|pull|pull,compound|strength|a|pullup|
pullover-machine|Pullover (machine)|lats|chest,triceps|machine|pullover-machine,pl-pullover|pull|pull,isolation|strength|b|pullover|
rope-cable-pullover|Pullover (cable, rope)|lats|triceps|cable|single-cable-column,rope-attachment|pull|pull,isolation|strength|b|pullover|
lying-cable-pullover|Lying pullover (cable)|lats|chest,triceps|cable|single-cable-column,flat-bench,straight-bar-attachment|pull|pull,isolation|strength|i|pullover|
weighted-back-extension|Back extension (weighted)|lower-back,glutes|hamstrings|bodyweight|hyperextension-bench,iron-plates|legs|hinge,isolation|strength|i|hinge|
back-extension-machine|Back extension (machine)|lower-back|glutes,hamstrings|machine|back-extension-machine|legs|hinge,isolation|strength|b|hinge|
trap-bar-shrug|Shrug (trap bar)|traps|forearms|barbell|trap-bar|pull|pull,isolation|strength|b|shrug|
smith-shrug|Shrug (Smith machine)|traps|forearms|smith|smith-machine|pull|pull,isolation|strength|b|shrug|
cable-shrug|Shrug (cable)|traps|forearms|cable|cable-crossover,straight-bar-attachment|pull|pull,isolation|strength|b|shrug|
kelso-shrug|Kelso shrug|upper-back,traps|rear-delts|dumbbell|fixed-dumbbells,adjustable-bench|pull|pull,isolation|strength|i|shrug|Chest-supported shrug
pl-shrug|Shrug (plate-loaded)|traps|forearms|machine|pl-shrug|pull|pull,isolation|strength|b|shrug|
ez-preacher-curl|Preacher curl (EZ bar)|biceps|forearms|ez-bar|ez-curl-bar,preacher-bench|pull|pull,isolation|strength|b|curl|
bayesian-curl|Bayesian curl (cable)|biceps||cable|single-cable-column,single-d-handle|pull|pull,isolation|strength|i|curl|Behind-the-body cable curl
single-arm-cable-curl|Single-arm curl (cable)|biceps|forearms|cable|single-cable-column,single-d-handle|pull|pull,isolation|strength|b|curl|
spider-curl-db|Spider curl (dumbbell)|biceps||dumbbell|fixed-dumbbells,adjustable-bench|pull|pull,isolation|strength|i|curl|
spider-curl-ez|Spider curl (EZ bar)|biceps||ez-bar|ez-curl-bar,adjustable-bench|pull|pull,isolation|strength|i|curl|
incline-cable-curl|Incline curl (cable)|biceps||cable|cable-crossover,adjustable-bench,single-d-handle|pull|pull,isolation|strength|i|curl|
biceps-curl-machine|Biceps curl (machine)|biceps|forearms|machine|biceps-curl-machine|pull|pull,isolation|strength|b|curl|Machine bicep curl
pl-preacher-curl|Preacher curl (plate-loaded)|biceps|forearms|machine|pl-preacher-curl|pull|pull,isolation|strength|b|curl|
single-arm-preacher-machine|Single-arm preacher curl (machine)|biceps||machine|preacher-curl-machine|pull|pull,isolation|strength|b|curl|
reverse-cable-curl-bar|Reverse curl (cable)|forearms,biceps||cable|single-cable-column,straight-bar-attachment|pull|pull,isolation|strength|b|curl|Reverse bicep curl (cable machine);Reverse grip cable curl
ez-reverse-curl|Reverse curl (EZ bar)|forearms,biceps||ez-bar|ez-curl-bar|pull|pull,isolation|strength|b|curl|
cross-body-cable-curl|Cross-body curl (cable)|biceps|forearms|cable|cable-crossover,single-d-handle|pull|pull,isolation|strength|i|curl|
waiter-curl|Waiter curl (dumbbell)|biceps||dumbbell|fixed-dumbbells|pull|pull,isolation|strength|b|curl|
band-curl|Curl (band)|biceps|forearms|band|tube-band,loop-band|pull|pull,isolation|strength|b|curl|
kb-curl|Curl (kettlebell)|biceps|forearms|kettlebell|cast-kettlebell|pull|pull,isolation|strength|b|curl|
single-arm-cable-preacher|Single-arm preacher curl (cable)|biceps||cable|single-cable-column,preacher-bench,single-d-handle|pull|pull,isolation|strength|i|curl|
hammer-preacher-db|Hammer preacher curl (dumbbell)|biceps,forearms||dumbbell|fixed-dumbbells,preacher-bench|pull|pull,isolation|strength|b|curl|
seated-incline-hammer|Seated hammer curl (dumbbell)|biceps,forearms||dumbbell|fixed-dumbbells,utility-bench|pull|pull,isolation|strength|b|curl|
triceps-press-machine|Triceps press (machine)|triceps|chest|machine|triceps-press-machine|push|push,compound|strength|b|dip|Triceps press machine;Seated dip machine (triceps)
single-arm-triceps-extension-cable|Single-arm overhead extension (cable)|triceps||cable|single-cable-column,single-d-handle|push|push,isolation|strength|b|trioh|Single arm tricep extension
single-arm-pushdown|Single-arm pushdown (cable)|triceps||cable|single-cable-column,single-d-handle|push|push,isolation|strength|b|tripush|
ez-overhead-extension|Overhead triceps extension (EZ bar)|triceps||ez-bar|ez-curl-bar,utility-bench|push|push,isolation|strength|b|trioh|French press (EZ bar)
db-overhead-extension-two-hand|Overhead triceps extension (dumbbell, two hands)|triceps||dumbbell|fixed-dumbbells,utility-bench|push|push,isolation|strength|b|trioh|
cable-cross-body-extension|Cross-body triceps extension (cable)|triceps||cable|cable-crossover,single-d-handle|push|push,isolation|strength|i|triext|
katana-extension|Katana extension (cable)|triceps||cable|single-cable-column,single-d-handle|push|push,isolation|strength|i|trioh|
smith-jm-press|JM press (Smith machine)|triceps|chest|smith|smith-machine,flat-bench|push|push,compound|strength|a|benchvar|
smith-close-grip-bench|Close-grip bench press (Smith machine)|triceps,chest|front-delts|smith|smith-machine,flat-bench|push|push,compound|strength|b|benchvar|
cable-triceps-kickback|Triceps kickback (cable)|triceps||cable|single-cable-column,single-d-handle|push|push,isolation|strength|b|triext|
band-pushdown|Triceps pushdown (band)|triceps||band|loop-band,door-anchor|push|push,isolation|strength|b|tripush|
db-skullcrusher|Skull crusher (dumbbell)|triceps||dumbbell|fixed-dumbbells,flat-bench|push|push,isolation|strength|b|triext|Lying triceps extension (dumbbell)
ez-cable-pushdown|Triceps pushdown (EZ cable bar)|triceps||cable|single-cable-column,ez-cable-bar|push|push,isolation|strength|b|tripush|
v-bar-pushdown|Triceps pushdown (V-bar)|triceps||cable|single-cable-column,v-bar|push|push,isolation|strength|b|tripush|
pl-triceps-extension|Triceps extension (plate-loaded)|triceps||machine|pl-dip|push|push,isolation|strength|b|triext|
overhead-triceps-machine|Overhead triceps extension (machine)|triceps||machine|triceps-extension-machine|push|push,isolation|strength|b|triext|
wrist-roller|Wrist roller|forearms||other|wrist-roller|pull|pull,isolation|strength|b|forearm|
db-wrist-curl|Wrist curl (dumbbell)|forearms||dumbbell|fixed-dumbbells,flat-bench|pull|pull,isolation|strength|b|forearm|
db-reverse-wrist-curl|Reverse wrist curl (dumbbell)|forearms||dumbbell|fixed-dumbbells,flat-bench|pull|pull,isolation|strength|b|forearm|
hand-gripper|Hand gripper squeeze|forearms||other|hand-gripper|pull|isolation|strength|b|grip|
dead-hang|Dead hang|forearms,lats||bodyweight|pull-up-bar|pull|isolation|strength|b|grip|Bar hang
towel-hang|Towel hang|forearms|lats|bodyweight|pull-up-bar,towel|pull|isolation|strength|i|grip|
farmers-hold|Farmer's hold (static)|forearms,traps||dumbbell|fixed-dumbbells,farmers-handles|pull|isolation,carry|strength|b|grip|
pinch-block-hold|Pinch block hold|forearms||other|pinch-block|pull|isolation|strength|i|grip|
fat-grip-hold|Thick-grip hold|forearms||other|fat-grips,fixed-dumbbells|pull|isolation|strength|i|grip|
finger-extension-band|Finger extension (band)|forearms||band|finger-bands|pull|isolation|strength|b|grip|
pendulum-squat|Pendulum squat|quads|glutes|machine|pendulum-squat|legs|squat,compound|strength|b|machinesquat|
belt-squat|Belt squat|quads,glutes|adductors|machine|belt-squat,dip-harness|legs|squat,compound|strength|b|machinesquat|
safety-bar-squat|Squat (safety squat bar)|quads,glutes|upper-back,lower-back|barbell|safety-squat-bar,power-rack|legs|squat,compound|strength|i|squat|SSB squat
high-bar-squat|High-bar back squat|quads,glutes|lower-back,adductors|barbell|olympic-barbell,power-rack|legs|squat,compound|strength|i|squat|
low-bar-squat|Low-bar back squat|glutes,quads|hamstrings,lower-back|barbell|olympic-barbell,power-rack|legs|squat,compound|powerlifting|a|squat|
pause-squat|Paused squat (barbell)|quads,glutes|lower-back|barbell|olympic-barbell,power-rack|legs|squat,compound|powerlifting|i|squat|
pin-squat|Pin squat|quads,glutes|lower-back|barbell|olympic-barbell,power-rack|legs|squat,compound|powerlifting|a|squat|Anderson squat
smith-front-squat|Front squat (Smith machine)|quads|glutes,abs|smith|smith-machine|legs|squat,compound|strength|i|squat|
heel-elevated-goblet|Heel-elevated goblet squat|quads|glutes|dumbbell|fixed-dumbbells,heel-wedge|legs|squat,compound|strength|b|squat|Cyclist goblet squat
cyclist-squat|Cyclist squat (barbell)|quads|glutes|barbell|olympic-barbell,heel-wedge|legs|squat,compound|strength|i|squat|
landmine-squat|Landmine squat|quads,glutes|abs|barbell|landmine,olympic-barbell|legs|squat,compound|strength|b|squat|
kb-front-squat|Front squat (kettlebell)|quads,glutes|abs|kettlebell|cast-kettlebell|legs|squat,compound|strength|b|squat|
double-kb-front-squat|Front squat (two kettlebells)|quads,glutes|abs,upper-back|kettlebell|cast-kettlebell|legs|squat,compound|strength|i|squat|
reverse-hack-squat|Reverse hack squat|glutes,quads|hamstrings|machine|pl-hack-squat|legs|squat,compound|strength|i|machinesquat|
v-squat|V-squat (machine)|quads,glutes||machine|v-squat|legs|squat,compound|strength|b|machinesquat|
squat-lunge-machine|Squat (lever machine)|quads,glutes||machine|pl-squat-lunge|legs|squat,compound|strength|b|machinesquat|
sissy-squat-machine|Sissy squat (bench)|quads||bodyweight|sissy-squat-bench|legs|squat,isolation|strength|i|machinesquat|
db-squat-1-5|1½-rep goblet squat|quads,glutes||dumbbell|fixed-dumbbells|legs|squat,compound|strength|i|squat|
single-leg-press|Single-leg leg press|quads,glutes|hamstrings|machine|pl-leg-press,selectorised-leg-press|legs|squat,compound|strength|b|legpress|
horizontal-leg-press|Leg press (horizontal, seated)|quads,glutes|hamstrings|machine|pl-horizontal-leg-press,selectorised-leg-press|legs|squat,compound|strength|b|legpress|Seated leg press
vertical-leg-press|Vertical leg press|quads,glutes||machine|vertical-leg-press|legs|squat,compound|strength|i|legpress|
linear-leg-press|Leg press (linear sled)|quads,glutes|hamstrings|machine|pl-linear-leg-press|legs|squat,compound|strength|b|legpress|
db-reverse-lunge|Reverse lunge (dumbbell)|quads,glutes|hamstrings|dumbbell|fixed-dumbbells|legs|lunge,compound|strength|b|lunge|
bb-reverse-lunge|Reverse lunge (barbell)|quads,glutes|hamstrings|barbell|olympic-barbell,power-rack|legs|lunge,compound|strength|i|lunge|
smith-reverse-lunge|Reverse lunge (Smith machine)|quads,glutes||smith|smith-machine|legs|lunge,compound|strength|b|lunge|
deficit-reverse-lunge|Deficit reverse lunge|glutes,quads|hamstrings|dumbbell|fixed-dumbbells,flat-step|legs|lunge,compound|strength|i|lunge|
curtsy-lunge|Curtsy lunge|glutes,quads|adductors,abductors|dumbbell|fixed-dumbbells|legs|lunge,compound|strength|b|lunge|
db-lateral-lunge|Lateral lunge (dumbbell)|adductors,quads|glutes|dumbbell|fixed-dumbbells|legs|lunge,compound|strength|b|lunge|Side lunge
cossack-squat|Cossack squat|adductors,quads|glutes|bodyweight|floor|legs|lunge,compound|mobility|i|lunge|
ffe-split-squat|Front-foot elevated split squat|quads,glutes|adductors|dumbbell|fixed-dumbbells,flat-step|legs|lunge,compound|strength|i|splitsquat|
bb-bulgarian|Bulgarian split squat (barbell)|quads,glutes|hamstrings|barbell|olympic-barbell,power-rack,flat-bench|legs|lunge,compound|strength|a|splitsquat|
smith-bulgarian|Bulgarian split squat (Smith machine)|quads,glutes||smith|smith-machine,flat-bench|legs|lunge,compound|strength|i|splitsquat|
kb-bulgarian|Bulgarian split squat (kettlebell)|quads,glutes||kettlebell|cast-kettlebell,flat-bench|legs|lunge,compound|strength|i|splitsquat|
bb-step-up|Step-up (barbell)|quads,glutes|hamstrings|barbell|olympic-barbell,plyo-box|legs|lunge,compound|strength|i|stepup|
lateral-step-up|Lateral step-up|quads,glutes|abductors|dumbbell|fixed-dumbbells,plyo-box|legs|lunge,compound|strength|b|stepup|
db-single-leg-rdl|Single-leg Romanian deadlift (dumbbell)|hamstrings,glutes|lower-back|dumbbell|fixed-dumbbells|legs|hinge,compound|strength|i|hinge|
kb-single-leg-rdl|Single-leg Romanian deadlift (kettlebell)|hamstrings,glutes|lower-back|kettlebell|cast-kettlebell|legs|hinge,compound|strength|i|hinge|
cable-single-leg-rdl|Single-leg Romanian deadlift (cable)|hamstrings,glutes|lower-back|cable|single-cable-column,single-d-handle|legs|hinge,compound|strength|i|hinge|
smith-rdl|Romanian deadlift (Smith machine)|hamstrings,glutes|lower-back|smith|smith-machine|legs|hinge,compound|strength|b|hinge|
b-stance-rdl|B-stance Romanian deadlift (dumbbell)|hamstrings,glutes|lower-back|dumbbell|fixed-dumbbells|legs|hinge,compound|strength|i|hinge|Kickstand RDL
cable-rdl|Romanian deadlift (cable)|hamstrings,glutes|lower-back|cable|single-cable-column,straight-bar-attachment|legs|hinge,compound|strength|b|hinge|
trap-bar-rdl|Romanian deadlift (trap bar)|hamstrings,glutes|lower-back,traps|barbell|trap-bar|legs|hinge,compound|strength|b|hinge|
kb-deadlift|Deadlift (kettlebell)|glutes,hamstrings|quads,lower-back|kettlebell|cast-kettlebell|legs|hinge,compound|strength|b|deadlift|
landmine-rdl|Romanian deadlift (landmine)|hamstrings,glutes|lower-back|barbell|landmine,olympic-barbell|legs|hinge,compound|strength|b|hinge|
snatch-grip-rdl|Snatch-grip Romanian deadlift|hamstrings,glutes,upper-back|lower-back,traps|barbell|olympic-barbell|legs|hinge,compound|strength|a|hinge|
paused-deadlift|Paused deadlift|hamstrings,glutes,lower-back|quads,upper-back|barbell|olympic-barbell,deadlift-platform|legs|hinge,compound|powerlifting|a|deadlift|
block-pull|Block pull|glutes,lower-back|hamstrings,traps,upper-back|barbell|olympic-barbell,pull-blocks|legs|hinge,compound|powerlifting|i|deadlift|
smith-deadlift|Deadlift (Smith machine)|glutes,hamstrings|lower-back,quads|smith|smith-machine|legs|hinge,compound|strength|b|deadlift|
hip-thrust-machine|Hip thrust (machine)|glutes|hamstrings|machine|hip-thrust-machine,hip-thrust-pin|legs|hinge,isolation|strength|b|thrust|
single-leg-hip-thrust|Single-leg hip thrust|glutes|hamstrings|bodyweight|hip-thrust-bench|legs|hinge,isolation|strength|i|thrust|
b-stance-hip-thrust|B-stance hip thrust (barbell)|glutes|hamstrings|barbell|olympic-barbell,hip-thrust-bench,hip-thrust-pad|legs|hinge,isolation|strength|i|thrust|
kb-hip-thrust|Hip thrust (kettlebell)|glutes|hamstrings|kettlebell|cast-kettlebell,flat-bench|legs|hinge,isolation|strength|b|thrust|
band-hip-thrust|Hip thrust (band)|glutes|hamstrings|band|loop-band,flat-bench|legs|hinge,isolation|strength|b|thrust|
db-glute-bridge|Glute bridge (dumbbell)|glutes|hamstrings|dumbbell|fixed-dumbbells,yoga-mat|legs|hinge,isolation|strength|b|thrust|
pl-glute-drive|Glute bridge (plate-loaded machine)|glutes|hamstrings|machine|pl-glute-drive|legs|hinge,isolation|strength|b|thrust|
frog-pump|Frog pump|glutes||bodyweight|yoga-mat|legs|hinge,isolation|strength|b|thrust|
single-leg-lying-curl|Single-leg lying leg curl|hamstrings|calves|machine|lying-leg-curl-machine|legs|isolation|strength|b|legcurl|Single leg curl
single-leg-seated-curl|Single-leg seated leg curl|hamstrings||machine|seated-leg-curl-machine|legs|isolation|strength|b|legcurl|
kneeling-leg-curl|Kneeling leg curl (machine)|hamstrings||machine|kneeling-leg-curl-machine,pl-kneeling-leg-curl|legs|isolation|strength|b|legcurl|
slider-leg-curl|Sliding leg curl|hamstrings|glutes|bodyweight|sliders|legs|isolation|strength|i|legcurl|
cable-standing-leg-curl|Standing leg curl (cable)|hamstrings||cable|single-cable-column,ankle-strap|legs|isolation|strength|b|legcurl|
pl-lying-leg-curl|Lying leg curl (plate-loaded)|hamstrings||machine|pl-lying-leg-curl|legs|isolation|strength|b|legcurl|
suspension-leg-curl|Leg curl (suspension trainer)|hamstrings|glutes|bodyweight|suspension-trainer|legs|isolation|strength|i|suspension|
reverse-nordic|Reverse Nordic|quads||bodyweight|yoga-mat|legs|isolation|strength|i|legext|
pl-leg-extension|Leg extension (plate-loaded)|quads||machine|pl-leg-extension|legs|isolation|strength|b|legext|
single-leg-machine-calf|Single-leg calf raise (machine)|calves||machine|standing-calf-machine|legs|isolation|strength|b|calf|
single-leg-smith-calf|Single-leg calf raise (Smith machine)|calves||smith|smith-machine,flat-step|legs|isolation|strength|b|calf|
tibialis-raise|Tibialis raise|calves||bodyweight|wall,tibia-machine|legs|isolation|strength|b|calf|Tib raise
hack-squat-calf-raise|Calf raise (hack squat machine)|calves||machine|pl-hack-squat|legs|isolation|strength|b|calf|
pl-standing-calf|Standing calf raise (plate-loaded)|calves||machine|pl-standing-calf|legs|isolation|strength|b|calf|
pl-seated-calf|Seated calf raise (plate-loaded)|calves||machine|pl-seated-calf|legs|isolation|strength|b|calf|
belt-squat-calf|Calf raise (belt squat)|calves||machine|belt-squat|legs|isolation|strength|b|calf|
copenhagen-plank|Copenhagen plank|adductors|obliques,abs|bodyweight|flat-bench|legs|core,isolation|strength|i|plank|
cable-hip-abduction|Hip abduction (cable)|abductors|glutes|cable|single-cable-column,ankle-strap|legs|isolation|strength|b|hipab|
band-lateral-walk|Lateral band walk|abductors,glutes||band|mini-band,fabric-hip-band|legs|isolation|strength|b|band|Monster walk (side)
side-lying-leg-raise|Side-lying leg raise|abductors|glutes|bodyweight|yoga-mat|legs|isolation|strength|b|hipab|
clamshell|Clamshell (banded)|glutes,abductors||band|mini-band|legs|isolation|strength|b|band|
fire-hydrant|Fire hydrant|glutes,abductors||bodyweight|yoga-mat|legs|isolation|strength|b|kickback|
multi-hip-abduction|Hip abduction (multi-hip machine)|abductors|glutes|machine|multi-hip-machine|legs|isolation|strength|b|hipab|
multi-hip-adduction|Hip adduction (multi-hip machine)|adductors||machine|multi-hip-machine|legs|isolation|strength|b|hipab|
glute-kickback-machine|Glute kickback (machine)|glutes|hamstrings|machine|glute-kickback-machine,multi-hip-machine|legs|isolation|strength|b|kickback|
banded-kickback|Glute kickback (band)|glutes||band|mini-band|legs|isolation|strength|b|kickback|
glute-45-extension|45° hip extension (glute focus)|glutes|hamstrings|bodyweight|hyperextension-bench|legs|hinge,isolation|strength|b|hinge|
knee-ab-wheel|Ab wheel rollout (kneeling)|abs|lats,obliques|other|ab-wheel|core|core,compound|strength|i|plank|
standing-ab-wheel|Ab wheel rollout (standing)|abs|lats,obliques|other|ab-wheel|core|core,compound|strength|a|plank|
dragon-flag|Dragon flag|abs|obliques,lats|bodyweight|flat-bench|core|core|strength|a|legraise|
hollow-hold|Hollow body hold|abs||bodyweight|yoga-mat|core|core|strength|b|plank|
hollow-rock|Hollow rock|abs||bodyweight|yoga-mat|core|core|strength|i|plank|
l-sit|L-sit|abs|triceps,quads|bodyweight|parallettes,dip-bars|core|core|strength|a|plank|
toes-to-bar|Toes to bar|abs|lats,forearms|bodyweight|pull-up-bar|core|core|strength|a|legraise|
captains-chair-knee-raise|Knee raise (captain's chair)|abs|obliques|bodyweight|dip-station|core|core|strength|b|legraise|Vertical knee raise
hanging-knee-raise|Hanging knee raise|abs|forearms|bodyweight|pull-up-bar|core|core|strength|b|legraise|
strap-hanging-leg-raise|Hanging leg raise (ab straps)|abs||bodyweight|pull-up-bar,nunchuck-straps|core|core|strength|i|legraise|
high-low-woodchop|Woodchop (cable, high to low)|obliques|abs,front-delts|cable|single-cable-column,single-d-handle|core|core|strength|b|rotation|
low-high-woodchop|Woodchop (cable, low to high)|obliques|abs,front-delts|cable|single-cable-column,single-d-handle|core|core|strength|b|rotation|
landmine-rotation|Landmine rotation|obliques|abs,front-delts|barbell|landmine,olympic-barbell|core|core|strength|i|rotation|Landmine rainbow
bird-dog|Bird dog|abs,lower-back|glutes|bodyweight|yoga-mat|core|core|strength|b|plank|
weighted-plank|Plank (weighted)|abs|obliques|bodyweight|iron-plates,weight-vest|core|core|strength|i|plank|
stir-the-pot|Stir the pot|abs|obliques|other|stability-ball|core|core|strength|i|plank|
oblique-cable-crunch|Oblique crunch (cable)|obliques|abs|cable|single-cable-column,single-d-handle|core|core|strength|b|crunch|
weighted-decline-sit-up|Decline sit-up (weighted)|abs|obliques|bodyweight|ab-bench,iron-plates|core|core|strength|i|crunch|
v-up|V-up|abs||bodyweight|yoga-mat|core|core|strength|i|crunch|
bicycle-crunch|Bicycle crunch|abs,obliques||bodyweight|yoga-mat|core|core|strength|b|crunch|
plank-shoulder-tap|Plank shoulder tap|abs|obliques,front-delts|bodyweight|yoga-mat|core|core|strength|b|plank|
side-plank-hip-dip|Side plank hip dip|obliques|abs|bodyweight|yoga-mat|core|core|strength|b|plank|
pl-ab-crunch|Ab crunch (plate-loaded)|abs||machine|pl-ab-crunch|core|core|strength|b|crunch|
rotary-torso|Rotary torso (machine)|obliques|abs|machine|rotary-torso|core|core|strength|b|rotation|
band-pallof|Pallof press (band)|obliques,abs||band|loop-band,tube-band|core|core|strength|b|antirotation|
half-kneeling-pallof|Half-kneeling Pallof press|obliques,abs|glutes|cable|single-cable-column,single-d-handle|core|core|strength|b|antirotation|
ab-mat-sit-up|Sit-up (ab mat)|abs||bodyweight|ab-mat|core|core|strength|b|crunch|
stability-ball-crunch|Crunch (stability ball)|abs||other|stability-ball|core|core|strength|b|crunch|
stability-ball-pike|Pike (stability ball)|abs|front-delts|other|stability-ball|core|core|strength|a|plank|
suspension-pike|Pike (suspension trainer)|abs|front-delts|bodyweight|suspension-trainer|core|core|strength|a|suspension|
suspension-knee-tuck|Knee tuck (suspension trainer)|abs||bodyweight|suspension-trainer|core|core|strength|i|suspension|
suspension-row|Row (suspension trainer)|upper-back,lats|biceps,rear-delts|bodyweight|suspension-trainer|pull|pull,compound|strength|b|suspension|
suspension-push-up|Push-up (suspension trainer)|chest|triceps,abs|bodyweight|suspension-trainer|push|push,compound|strength|i|suspension|
suspension-chest-fly|Chest fly (suspension trainer)|chest|front-delts,abs|bodyweight|suspension-trainer|push|push,isolation|strength|a|suspension|
suspension-y-raise|Y-raise (suspension trainer)|rear-delts,traps|upper-back|bodyweight|suspension-trainer|pull|pull,isolation|strength|i|suspension|
suspension-face-pull|Face pull (suspension trainer)|rear-delts|upper-back|bodyweight|suspension-trainer|pull|pull,isolation|strength|b|suspension|
suspension-curl|Curl (suspension trainer)|biceps||bodyweight|suspension-trainer|pull|pull,isolation|strength|b|suspension|
suspension-triceps-ext|Triceps extension (suspension trainer)|triceps||bodyweight|suspension-trainer|push|push,isolation|strength|i|suspension|
suspension-pistol|Pistol squat (suspension-assisted)|quads,glutes||bodyweight|suspension-trainer|legs|squat,compound|strength|i|suspension|
suspension-lunge|Lunge (suspension trainer)|quads,glutes||bodyweight|suspension-trainer|legs|lunge,compound|strength|i|suspension|
suspension-atomic-push-up|Atomic push-up (suspension trainer)|chest,abs|triceps|bodyweight|suspension-trainer|push|push,compound|strength|a|suspension|
band-row|Row (band)|upper-back,lats|biceps|band|tube-band,loop-band,door-anchor|pull|pull,compound|strength|b|band|
band-chest-press|Chest press (band)|chest|triceps|band|tube-band,loop-band,door-anchor|push|push,compound|strength|b|band|
band-good-morning|Good morning (band)|hamstrings,glutes|lower-back|band|loop-band|legs|hinge,compound|strength|b|band|
band-lat-pulldown|Lat pulldown (band)|lats|biceps|band|loop-band,door-anchor|pull|pull,compound|strength|b|band|
band-glute-bridge|Glute bridge (band)|glutes|hamstrings|band|mini-band,fabric-hip-band|legs|hinge,isolation|strength|b|band|
band-woodchop|Woodchop (band)|obliques|abs|band|tube-band,door-anchor|core|core|strength|b|band|
band-internal-rotation|Internal rotation (band)|front-delts|chest|band|tube-band,flat-therapy-band|push|isolation|strength|b|band|
band-ytw|Y-T-W raise (band)|rear-delts,traps|upper-back|band|flat-therapy-band|pull|isolation|strength|b|band|
band-deadlift|Deadlift (band)|glutes,hamstrings|lower-back|band|loop-band|legs|hinge,compound|strength|b|band|
band-split-squat|Split squat (band)|quads,glutes||band|loop-band|legs|lunge,compound|strength|b|band|
band-overhead-triceps|Overhead triceps extension (band)|triceps||band|loop-band,tube-band|push|push,isolation|strength|b|band|
kb-single-arm-swing|Single-arm swing (kettlebell)|glutes,hamstrings|lower-back,obliques,forearms|kettlebell|cast-kettlebell|legs|hinge,compound|conditioning|i|kb|
kb-american-swing|American swing (kettlebell)|glutes,hamstrings|front-delts,lower-back|kettlebell|cast-kettlebell|legs|hinge,compound|conditioning|i|kb|Overhead swing
kb-halo|Halo (kettlebell)|front-delts,side-delts|abs,traps|kettlebell|cast-kettlebell|push|mobility|mobility|b|kb|
kb-gorilla-swing|Two-hand swing (heavy, Russian)|glutes,hamstrings|lower-back,forearms|kettlebell|competition-kettlebell|legs|hinge,compound|conditioning|i|kb|Russian kettlebell swing
kb-rdl|Romanian deadlift (kettlebell)|hamstrings,glutes|lower-back|kettlebell|cast-kettlebell|legs|hinge,compound|strength|b|hinge|
kb-overhead-carry|Overhead carry (kettlebell)|front-delts,abs|traps,obliques|kettlebell|cast-kettlebell|core|carry,compound|strength|i|carry|Waiter's walk
kb-rack-carry|Front rack carry (kettlebell)|abs,upper-back|obliques|kettlebell|cast-kettlebell|core|carry,compound|strength|i|carry|
kb-around-world|Around the world (kettlebell)|abs,obliques|forearms|kettlebell|cast-kettlebell|core|core|conditioning|b|kb|
kb-rack-lunge|Front rack reverse lunge (kettlebell)|quads,glutes|abs|kettlebell|cast-kettlebell|legs|lunge,compound|strength|i|lunge|
kb-snatch-single|Single-arm snatch (kettlebell)|glutes,front-delts|hamstrings,traps|kettlebell|competition-kettlebell|legs|hinge,compound|olympic|a|kb|
kb-long-cycle|Clean and jerk (kettlebell, long cycle)|front-delts,glutes|quads,triceps|kettlebell|competition-kettlebell|push|push,compound|olympic|a|kb|
kb-bent-press|Bent press (kettlebell)|front-delts,obliques|triceps|kettlebell|cast-kettlebell|push|push,compound|strength|a|kb|
hang-power-snatch|Hang power snatch|glutes,hamstrings,traps|front-delts,quads|barbell|olympic-barbell,bumper-plates|legs|hinge,compound|olympic|a|olympic|
block-snatch|Snatch from blocks|glutes,quads,traps|front-delts,hamstrings|barbell|olympic-barbell,pull-blocks|legs|hinge,squat,compound|olympic|a|olympic|
muscle-snatch|Muscle snatch|traps,front-delts|glutes,hamstrings|barbell|olympic-barbell,technique-bar|pull|pull,compound|olympic|i|olympic|
power-jerk|Power jerk|front-delts,quads|triceps,glutes|barbell|olympic-barbell,jerk-blocks|push|push,compound|olympic|a|olympic|
clean-pull|Clean pull|glutes,hamstrings,traps|quads,lower-back|barbell|olympic-barbell,bumper-plates|legs|hinge,compound|olympic|i|olympic|
snatch-pull|Snatch pull|glutes,hamstrings,traps|quads,lower-back|barbell|olympic-barbell,bumper-plates|legs|hinge,compound|olympic|i|olympic|
tall-clean|Tall clean|quads,traps|front-delts|barbell|olympic-barbell,technique-bar|legs|squat,compound|olympic|a|olympic|
db-snatch|Snatch (dumbbell, single arm)|glutes,hamstrings,front-delts|traps,quads|dumbbell|fixed-dumbbells|legs|hinge,compound|olympic|i|olympic|
db-hang-clean|Hang clean (dumbbell)|glutes,hamstrings|traps,front-delts,quads|dumbbell|fixed-dumbbells|legs|hinge,compound|olympic|i|olympic|
clean-and-jerk|Clean and jerk|quads,glutes,front-delts|hamstrings,traps,triceps|barbell|olympic-barbell,bumper-plates|legs|squat,push,compound|olympic|a|olympic|
hang-power-clean|Hang power clean|glutes,hamstrings,traps|quads,front-delts|barbell|olympic-barbell,bumper-plates|legs|hinge,compound|olympic|i|olympic|
treadmill-run|Running (treadmill)|cardio|quads,calves|cardio|treadmill|cardio|cardio|cardio|b|cardio|
outdoor-run|Running (outdoor)|cardio|quads,calves,hamstrings|cardio|running-track|cardio|cardio|cardio|b|cardio|Run
outdoor-walk|Walking (outdoor)|cardio|calves|cardio|running-track|cardio|cardio|cardio|b|cardio|Walk
hiking|Hiking|cardio|glutes,quads,calves|cardio|running-track|cardio|cardio|cardio|b|cardio|
outdoor-cycling|Cycling (outdoor)|cardio|quads,glutes|cardio|road-bike|cardio|cardio|cardio|b|cardio|Bike ride
spin-bike|Indoor cycling|cardio|quads,glutes|cardio|spin-bike|cardio|cardio|cardio|b|cardio|Spin class
recumbent-bike|Recumbent bike|cardio|quads|cardio|recumbent-bike|cardio|cardio|cardio|b|cardio|
bike-erg|Bike ergometer|cardio|quads,glutes|cardio|bike-erg|cardio|cardio|cardio|b|cardio|
curved-treadmill-run|Running (curved treadmill)|cardio|hamstrings,glutes,calves|cardio|curved-treadmill|cardio|cardio|cardio|i|cardio|
vertical-climber|Vertical climber|cardio|lats,quads|cardio|vertical-climber|cardio|cardio|cardio|i|cardio|
arc-trainer|Arc trainer|cardio|glutes,quads|cardio|arc-trainer|cardio|cardio|cardio|b|cardio|
arm-ergometer|Arm ergometer|cardio|front-delts,upper-back|cardio|upper-body-ergometer|cardio|cardio|cardio|b|cardio|Upper body bike
ladder-climber|Ladder climber|cardio|lats,quads,glutes|cardio|ladder-climber|cardio|cardio|cardio|i|cardio|
walking-pad|Walking (walking pad)|cardio|calves|cardio|walking-pad|cardio|cardio|cardio|b|cardio|
swim-freestyle|Swimming (front crawl)|cardio|lats,front-delts|cardio|swimming-pool|cardio|cardio|cardio|i|cardio|Freestyle swim
swim-breaststroke|Swimming (breaststroke)|cardio|chest,adductors|cardio|swimming-pool|cardio|cardio|cardio|i|cardio|
aqua-jog|Aqua jogging|cardio|quads,hamstrings|cardio|swimming-pool|cardio|cardio|cardio|b|cardio|Pool running
hill-sprints|Hill sprints|cardio|glutes,quads,calves|cardio|running-track|cardio|cardio|conditioning|i|conditioning|
sprint-intervals|Sprint intervals|cardio|hamstrings,glutes|cardio|running-track,treadmill|cardio|cardio|conditioning|i|conditioning|
shuttle-run|Shuttle run|cardio|quads,calves|cardio|cones|cardio|cardio|conditioning|b|conditioning|
sled-drag|Sled drag (backwards)|quads|calves,glutes|other|drag-sled,sled-harness|legs|cardio,compound|conditioning|b|conditioning|
sled-pull-rope|Sled rope pull|upper-back,lats|biceps,forearms|other|drag-sled,battle-rope|pull|pull,compound|conditioning|b|conditioning|
battle-rope-waves|Battle rope waves|front-delts,cardio|forearms,abs|other|battle-rope|cardio|cardio|conditioning|b|conditioning|
battle-rope-slams|Battle rope slams|front-delts,abs|lats,cardio|other|battle-rope|cardio|cardio|conditioning|b|conditioning|
bear-crawl|Bear crawl|abs,front-delts|quads|bodyweight|floor|core|core,compound|conditioning|b|conditioning|
crab-walk|Crab walk|triceps,glutes|rear-delts|bodyweight|floor|core|compound|conditioning|b|conditioning|
sandbag-carry|Sandbag bear-hug carry|upper-back,abs|biceps,quads|other|sandbag|core|carry,compound|strongman|i|carry|
sandbag-clean|Sandbag clean|glutes,hamstrings|upper-back,biceps|other|sandbag|legs|hinge,compound|strongman|i|conditioning|
sandbag-shouldering|Sandbag to shoulder|glutes,upper-back|biceps,abs|other|sandbag|legs|hinge,compound|strongman|i|conditioning|
wall-ball|Wall ball|quads,front-delts|glutes,triceps|other|wall-ball|legs|squat,push,compound|conditioning|b|conditioning|
db-thruster|Thruster (dumbbell)|quads,front-delts|glutes,triceps|dumbbell|fixed-dumbbells|legs|squat,push,compound|conditioning|i|conditioning|
devil-press|Devil press|front-delts,glutes|chest,hamstrings,triceps|dumbbell|fixed-dumbbells|push|compound|conditioning|a|conditioning|
man-maker|Man maker|chest,front-delts,upper-back|quads,triceps|dumbbell|fixed-dumbbells|push|compound|conditioning|a|conditioning|
sledgehammer-strike|Sledgehammer tyre strike|obliques,abs|lats,forearms|other|sledgehammer,tyre|core|core,compound|conditioning|i|conditioning|
jumping-jack|Jumping jack|cardio|calves|bodyweight|floor|cardio|cardio|conditioning|b|conditioning|Star jump
high-knees|High knees|cardio|quads,abs|bodyweight|floor|cardio|cardio|conditioning|b|conditioning|
skater-jump|Skater jump|glutes,quads|abductors,calves|bodyweight|floor|legs|lunge,compound|plyometric|i|jump|Speed skater
broad-jump|Broad jump|glutes,quads|hamstrings,calves|bodyweight|floor|legs|squat,compound|plyometric|i|jump|Standing long jump
depth-jump|Depth jump|quads,glutes|calves|bodyweight|plyo-box|legs|squat,compound|plyometric|a|jump|
seated-box-jump|Seated box jump|quads,glutes|calves|bodyweight|plyo-box,flat-bench|legs|squat,compound|plyometric|i|jump|
single-leg-box-jump|Single-leg box jump|quads,glutes|calves|bodyweight|plyo-box|legs|squat,compound|plyometric|a|jump|
pogo-jumps|Pogo jumps|calves||bodyweight|floor|legs|isolation|plyometric|b|jump|
lateral-hurdle-hops|Lateral hurdle hops|calves,quads|abductors|bodyweight|hurdles|legs|compound|plyometric|i|jump|
agility-ladder-drills|Agility ladder drills|calves,cardio|quads|other|agility-ladder|cardio|cardio|plyometric|b|jump|
plyo-push-up|Clap push-up|chest|triceps,front-delts|bodyweight|floor|push|push,compound|plyometric|a|pushup|Plyometric push-up
med-ball-chest-pass|Chest pass (medicine ball)|chest|triceps,front-delts|other|medicine-ball,wall|push|push,compound|plyometric|b|jump|
med-ball-rotational-throw|Rotational throw (medicine ball)|obliques|abs,glutes|other|medicine-ball,wall|core|core|plyometric|i|jump|
med-ball-overhead-throw|Overhead throw (medicine ball)|lats,abs|triceps,glutes|other|medicine-ball|core|compound|plyometric|i|jump|
worlds-greatest-stretch|World's greatest stretch|glutes,hamstrings|upper-back,adductors|bodyweight|yoga-mat|mobility|mobility|mobility|b|mobility|
hip-90-90|90/90 hip switch|glutes|adductors,abductors|bodyweight|yoga-mat|mobility|mobility|mobility|b|mobility|
cat-cow|Cat-cow|lower-back,upper-back|abs|bodyweight|yoga-mat|mobility|mobility|mobility|b|mobility|
open-book|Open book (thoracic rotation)|upper-back|chest|bodyweight|yoga-mat|mobility|mobility|mobility|b|mobility|
hip-airplane|Hip airplane|glutes|abductors,adductors|bodyweight|floor|mobility|mobility|mobility|i|mobility|
knee-to-wall|Knee-to-wall ankle mobilisation|calves||bodyweight|wall|mobility|mobility|mobility|b|mobility|Ankle dorsiflexion drill
couch-stretch|Couch stretch|quads|glutes|bodyweight|wall,yoga-mat|mobility|mobility|stretching|b|stretch|
deep-squat-hold|Deep squat hold|adductors,quads|calves,lower-back|bodyweight|floor|mobility|mobility|mobility|b|mobility|
shoulder-pass-through|Shoulder pass-through|front-delts,chest|rear-delts|other|dowel,loop-band|mobility|mobility|mobility|b|mobility|Shoulder dislocates
wall-slide|Wall slide|traps,rear-delts|upper-back|bodyweight|wall|mobility|mobility|mobility|b|mobility|
scapular-push-up|Scapular push-up|upper-back|chest|bodyweight|floor|mobility|mobility|mobility|b|mobility|Serratus push-up
jefferson-curl|Jefferson curl|hamstrings,lower-back||dumbbell|light-dumbbells,plyo-box|mobility|mobility|mobility|a|mobility|
inchworm|Inchworm|hamstrings,abs|front-delts|bodyweight|floor|mobility|mobility|mobility|b|mobility|
leg-swing-front|Leg swings (front to back)|hamstrings,quads||bodyweight|wall|mobility|mobility|mobility|b|mobility|
leg-swing-side|Leg swings (side to side)|adductors,abductors||bodyweight|wall|mobility|mobility|mobility|b|mobility|
arm-circles|Arm circles|front-delts,side-delts||bodyweight|floor|mobility|mobility|mobility|b|mobility|
thread-the-needle|Thread the needle|upper-back|rear-delts|bodyweight|yoga-mat|mobility|mobility|mobility|b|mobility|
childs-pose|Child's pose|lats,lower-back||bodyweight|yoga-mat|mobility|mobility|stretching|b|stretch|
pigeon-pose|Pigeon pose|glutes|abductors|bodyweight|yoga-mat|mobility|mobility|stretching|b|stretch|
frog-stretch|Frog stretch|adductors||bodyweight|yoga-mat|mobility|mobility|stretching|b|stretch|
doorway-pec-stretch|Doorway chest stretch|chest|front-delts|bodyweight|wall|mobility|mobility|stretching|b|stretch|
sleeper-stretch|Sleeper stretch|rear-delts||bodyweight|yoga-mat|mobility|mobility|stretching|b|stretch|
foam-roller-t-spine|Thoracic extension (foam roller)|upper-back||other|foam-roller|mobility|mobility|mobility|b|mobility|
banded-hip-distraction|Banded hip distraction|glutes|adductors|band|loop-band,power-rack|mobility|mobility|mobility|i|mobility|
dead-bug-band|Dead bug (banded)|abs||band|loop-band|core|core|strength|i|plank|
half-kneeling-hip-flexor|Half-kneeling hip flexor stretch|quads|abs|bodyweight|yoga-mat|mobility|mobility|stretching|b|stretch|
standing-calf-stretch-wall|Calf stretch (wall)|calves||bodyweight|wall|mobility|mobility|stretching|b|stretch|
slant-board-calf-stretch|Calf stretch (slant board)|calves||other|slant-board|mobility|mobility|stretching|b|stretch|
strap-hamstring-stretch|Lying hamstring stretch (strap)|hamstrings||other|stretch-strap,yoga-mat|mobility|mobility|stretching|b|stretch|
lat-stretch-rack|Lat stretch (hanging from rack)|lats||bodyweight|power-rack|mobility|mobility|stretching|b|stretch|
scorpion-stretch|Scorpion stretch|lower-back,obliques|quads|bodyweight|yoga-mat|mobility|mobility|mobility|i|mobility|
spiderman-lunge|Spiderman lunge with rotation|glutes,adductors|upper-back|bodyweight|floor|mobility|mobility|mobility|b|mobility|
massage-ball-glutes|Glute release (massage ball)|glutes||other|massage-ball|mobility|mobility|mobility|b|mobility|
massage-ball-feet|Foot release (massage ball)|calves||other|massage-ball|mobility|mobility|mobility|b|mobility|
peanut-t-spine|Upper back release (double ball)|upper-back||other|peanut-ball|mobility|mobility|mobility|b|mobility|
indian-club-swings|Indian club swings|front-delts,rear-delts|forearms|other|indian-clubs|mobility|mobility|mobility|i|mobility|
steel-mace-360|Steel mace 360|front-delts,lats|obliques,forearms|other|steel-mace|mobility|mobility|conditioning|i|mobility|
clubbell-mill|Clubbell mill|front-delts,lats|forearms,obliques|other|clubbell|mobility|mobility|conditioning|i|mobility|
balance-pad-single-leg|Single-leg balance (balance pad)|calves|glutes,abductors|other|balance-pad|mobility|mobility|mobility|b|mobility|
wobble-board-balance|Wobble board balance|calves|abs|other|wobble-board|mobility|mobility|mobility|b|mobility|
punch-bag-rounds|Punch bag rounds|front-delts,obliques|chest,triceps,cardio|other|punch-bag,boxing-gloves|cardio|cardio|conditioning|b|conditioning|Heavy bag
shadow-boxing|Shadow boxing|front-delts,cardio|obliques|bodyweight|floor|cardio|cardio|conditioning|b|conditioning|
yoke-carry|Yoke carry|quads,upper-back,abs|glutes,traps|other|yoke|core|carry,compound|strongman|a|carry|
keg-carry|Keg carry|upper-back,abs|biceps|other|keg|core|carry,compound|strongman|a|carry|
frame-carry|Frame carry|forearms,traps|quads,abs|other|frame-carry|core|carry,compound|strongman|a|carry|
circus-db-press|Circus dumbbell press|front-delts|triceps,obliques|dumbbell|circus-dumbbell|push|push,compound|strongman|a|ohp|
axle-deadlift|Deadlift (axle)|glutes,hamstrings,forearms|lower-back,traps|barbell|axle-bar|legs|hinge,compound|strongman|a|deadlift|
axle-clean-press|Axle clean and press|front-delts,glutes|triceps,traps|barbell|axle-bar|push|push,compound|strongman|a|ohp|
log-clean-press|Log clean and press|front-delts,triceps|glutes,upper-back|barbell|log|push|push,compound|strongman|a|ohp|
stone-to-shoulder|Stone to shoulder|glutes,upper-back|biceps,lower-back|other|husafell|legs|hinge,compound|strongman|a|carry|
swiss-bar-bench|Bench press (multi-grip bar)|chest,triceps|front-delts|barbell|swiss-bar,olympic-flat-bench|push|push,compound|strength|i|benchvar|Neutral-grip bench press (Swiss bar)
swiss-bar-ohp|Overhead press (multi-grip bar)|front-delts|triceps|barbell|swiss-bar|push|push,compound|strength|i|ohp|
cambered-bar-squat|Squat (cambered bar)|quads,glutes|upper-back,lower-back|barbell|cambered-bar,power-rack|legs|squat,compound|strength|a|squat|
buffalo-bar-squat|Squat (bow bar)|quads,glutes|lower-back|barbell|buffalo-bar,power-rack|legs|squat,compound|strength|i|squat|
cambered-bench|Bench press (cambered bar)|chest|triceps,front-delts|barbell|cambered-bar,olympic-flat-bench|push|push,compound|strength|a|benchvar|
trap-bar-jump|Trap bar jump|quads,glutes|calves|barbell|trap-bar|legs|squat,compound|plyometric|i|jump|
trap-bar-carry|Farmer's carry (trap bar)|forearms,traps|quads,abs|barbell|trap-bar|core|carry,compound|strength|b|carry|
db-suitcase-deadlift|Suitcase deadlift (dumbbell)|glutes,obliques|hamstrings,forearms|dumbbell|fixed-dumbbells|legs|hinge,compound|strength|b|deadlift|
db-deadlift|Deadlift (dumbbell)|glutes,hamstrings|lower-back,forearms|dumbbell|fixed-dumbbells|legs|hinge,compound|strength|b|deadlift|
db-sumo-squat|Sumo squat (dumbbell)|adductors,glutes|quads|dumbbell|fixed-dumbbells|legs|squat,compound|strength|b|squat|
smith-sumo-squat|Sumo squat (Smith machine)|adductors,glutes|quads|smith|smith-machine|legs|squat,compound|strength|b|squat|
smith-lunge|Forward lunge (Smith machine)|quads,glutes||smith|smith-machine|legs|lunge,compound|strength|b|lunge|
cable-pull-through-rope|Pull-through (cable, low rope, kneeling)|glutes|hamstrings|cable|single-cable-column,rope-attachment|legs|hinge,isolation|strength|b|hinge|
db-pullover-straight|Straight-arm pullover (dumbbell)|lats|chest,triceps|dumbbell|fixed-dumbbells,flat-bench|pull|pull,isolation|strength|b|pullover|
smith-incline-close|Reverse-grip incline press (Smith machine)|chest,front-delts|triceps|smith|smith-machine,adjustable-bench|push|push,compound|strength|i|benchvar|
db-reverse-grip-bench|Reverse-grip bench press (dumbbell)|chest|triceps,front-delts|dumbbell|fixed-dumbbells,flat-bench|push|push,compound|strength|i|benchvar|
cable-y-raise-prone|Prone Y-raise (dumbbell)|traps,rear-delts|upper-back|dumbbell|light-dumbbells,adjustable-bench|pull|pull,isolation|strength|b|rear|
cable-external-rotation-90|External rotation at 90° (cable)|rear-delts|upper-back|cable|single-cable-column,single-d-handle|pull|isolation|strength|i|band|
db-external-rotation-side|Side-lying external rotation (dumbbell)|rear-delts||dumbbell|light-dumbbells,yoga-mat|pull|isolation|strength|b|band|
neck-flexion-plate|Neck flexion (plate)|traps||other|iron-plates,flat-bench|pull|isolation|strength|i|crunch|
neck-machine-extension|Neck extension (machine)|traps||machine|neck-machine|pull|isolation|strength|b|crunch|
head-harness-extension|Neck extension (head harness)|traps||other|cable-head-harness,iron-plates|pull|isolation|strength|i|crunch|
wrist-curl-machine|Wrist curl (machine)|forearms||machine|wrist-curl-machine|pull|isolation|strength|b|forearm|
pl-bicep-curl|Standing biceps curl (plate-loaded)|biceps||machine|pl-bicep-curl|pull|pull,isolation|strength|b|curl|
dual-rope-pushdown|Triceps pushdown (two ropes)|triceps||cable|single-cable-column,dual-rope|push|push,isolation|strength|b|tripush|
dual-rope-face-pull|Face pull (two ropes)|rear-delts|upper-back|cable|single-cable-column,dual-rope|pull|pull,isolation|strength|b|rear|
ball-grip-pulldown|Lat pulldown (ball grips)|lats,forearms|biceps|cable|lat-pulldown-station,ball-grip|pull|pull,compound|strength|i|pulldown|
cable-belt-hip-thrust|Hip extension (cable belt)|glutes|hamstrings|cable|single-cable-column,cable-belt|legs|hinge,isolation|strength|i|hinge|
ankle-weight-kickback|Glute kickback (ankle weight)|glutes||other|ankle-weights,yoga-mat|legs|isolation|strength|b|kickback|
weighted-vest-walk|Rucking (weighted vest)|cardio|quads,glutes,traps|other|weight-vest,running-track|cardio|cardio|conditioning|b|cardio|Weighted walk
weighted-step-up-vest|Step-up (weight vest)|quads,glutes||other|weight-vest,plyo-box|legs|lunge,compound|strength|b|stepup|
weighted-pull-up-vest|Pull-up (weight vest)|lats|biceps,upper-back|bodyweight|pull-up-bar,weight-vest|pull|pull,compound|strength|a|pullup|
rope-climb|Rope climb|lats,biceps,forearms|abs|bodyweight|climbing-rope|pull|pull,compound|strength|a|pullup|
peg-board-climb|Peg board climb|lats,biceps|forearms,abs|bodyweight|peg-board|pull|pull,compound|strength|a|pullup|
monkey-bar-traverse|Monkey bar traverse|lats,forearms|biceps|bodyweight|monkey-bars|pull|pull,compound|strength|i|pullup|
wall-bar-leg-raise|Leg raise (wall bars)|abs||bodyweight|wall-bars|core|core|strength|i|legraise|
stair-runs|Stair runs|cardio|quads,glutes,calves|bodyweight|stairs|cardio|cardio|conditioning|b|conditioning|
parachute-sprint|Resisted sprint (parachute)|cardio|hamstrings,glutes|other|parachute|cardio|cardio|conditioning|i|conditioning|
weighted-rope-skip|Skipping (weighted rope)|calves,cardio|forearms,front-delts|other|weighted-rope|cardio|cardio|conditioning|i|conditioning|
bulgarian-bag-spin|Crescent bag spin|obliques,front-delts|upper-back|other|bulgarian-bag|core|core|conditioning|i|conditioning|
slam-ball-slam|Ball slam (slam ball)|lats,abs|front-delts,triceps|other|slam-ball|core|compound|conditioning|b|conditioning|
bosu-squat|Squat (half balance ball)|quads,glutes|abs|other|bosu|legs|squat,compound|strength|i|squat|
plate-pinch-carry|Plate pinch carry|forearms||other|iron-plates|core|carry|strength|i|carry|
rice-bucket|Rice bucket grip drills|forearms||other|rice-bucket|pull|isolation|strength|b|grip|
grip-ball-squeeze|Grip ball squeeze|forearms||other|grip-ball|pull|isolation|strength|b|grip|
mini-ball-crunch|Crunch (mini ball under back)|abs||other|mini-ball|core|core|strength|b|crunch|
massage-stick-quads|Quad release (massage stick)|quads||other|massage-stick|mobility|mobility|mobility|b|mobility|
yoga-block-bridge|Bridge with block squeeze|glutes,adductors|hamstrings|other|yoga-block|legs|hinge,isolation|strength|b|thrust|
pl-calf-donkey|Donkey calf raise (machine)|calves||machine|pl-calf-donkey|legs|isolation|strength|b|calf|
pl-high-row-single|Single-arm high row (plate-loaded)|lats|biceps,rear-delts|machine|pl-high-row|pull|pull,compound|strength|b|row|
pl-incline-single|Single-arm incline press (plate-loaded)|chest,front-delts|triceps|machine|pl-incline-press|push|push,compound|strength|b|inclinepress|
cable-crossover-standing-mid|Standing cable fly (mid pulley)|chest|front-delts|cable|cable-crossover,single-d-handle|push|push,isolation|strength|b|fly|
deficit-db-push-up|Push-up on dumbbells|chest|triceps,front-delts|dumbbell|hex-dumbbells|push|push,compound|strength|i|pushup|
loadable-db-row|Row (loadable dumbbell)|lats,upper-back|biceps|dumbbell|loadable-dumbbell,flat-bench|pull|pull,compound|strength|i|row|
smith-hip-thrust-b|Single-leg hip thrust (Smith machine)|glutes|hamstrings|smith|smith-machine,hip-thrust-bench|legs|hinge,isolation|strength|i|thrust|
`
