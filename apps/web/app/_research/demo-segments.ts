// Display excerpt of the verified IndEgo review projection (1:25.6–1:54.0, frames 856–1140).
// Times are clip-relative seconds from 85.6 s in User_15_410_0511_1_480.mp4.
export const demoSegments = [
  [
    0.0,
    5.2,
    "856",
    "908",
    "Pass RAM stick from right hand to left hand, open RAM stick slot with right hand.",
  ],
  [
    5.2,
    14.3,
    "908",
    "999",
    "Insert RAM stick into motherboard slot with both hands.",
  ],
  [
    14.3,
    16.6,
    "999",
    "1022",
    "Pick up the black and blue object from the bottom left of the table with the left hand.",
  ],
  [
    16.6,
    21.5,
    "1022",
    "1071",
    "Place the black cable on the left side of the gray container with the left hand and lift the computer case with both hands.",
  ],
  [
    21.5,
    28.4,
    "1071",
    "1140",
    "Close computer case with both hands, press computer case with both hands.",
  ],
] as const;

// Display intervals from the matching ViDiHand2 hand-pose run on frames 856–1139.
export const demoHandPresence = {
  left: [
    [0.0, 17.9, "present"],
    [18.5, 28.4, "present"],
  ],
  right: [
    [0.0, 15.2, "present"],
    [17.7, 28.4, "present"],
  ],
} as const;
