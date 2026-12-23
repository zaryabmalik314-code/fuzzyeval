// Hand-written answers and scores for the keyless examples. Not model output.
// Scores are relevance, accuracy, completeness, clarity, from 0 to 10.
export const EXAMPLES = [
  {
    id: "close",
    name: "Two good answers",
    prompt: "Why is the sky blue?",
    scores: [[9, 9, 9, 7.5], [9, 8.5, 4.5, 9]],
    responses: [
      { model_name: "Sample answer A", provider: "sample", model_id: "sample-a", response_text: `Sunlight looks white, but it is a mix of every colour. As it passes through the air, gas molecules scatter the light in all directions.

**Shorter wavelengths scatter far more than longer ones.** This is called Rayleigh scattering, and its strength grows with the inverse fourth power of wavelength. Blue light is scattered several times more than red.

So when you look up, away from the sun, you mostly see scattered blue light.

- **Why not violet?** The sun gives off less of it, the upper atmosphere absorbs some, and our eyes are less sensitive to it.
- **Why are sunsets red?** The light crosses much more air, so most of the blue has been scattered out before it reaches you.` },
      { model_name: "Sample answer B", provider: "sample", model_id: "sample-b", response_text: `The sky is blue because air scatters blue light more than red light.

Sunlight contains all colours. Blue has a shorter wavelength, so tiny gas molecules in the atmosphere bounce it around more. That scattered blue light reaches your eyes from every part of the sky.` },
    ],
  },
  {
    id: "wrong",
    name: "Confident but wrong",
    prompt: "Why is the sky blue?",
    scores: [[9.5, 1, 9, 9.5], [8.5, 9, 4, 7]],
    responses: [
      { model_name: "Sample answer A", provider: "sample", model_id: "sample-a", response_text: `The sky is blue because it **reflects the colour of the ocean**.

Water covers about 71% of the Earth. Sunlight strikes the oceans, which absorb every colour except blue, and that blue light bounces up into the air. The atmosphere then acts like a giant mirror and shows it back to us.

This explains everything we see:

- **Over deserts** the sky looks paler, because there is less water nearby.
- **At sunset** the sun sits too low to light the ocean, so the blue fades and red takes over.
- **At night** no light reaches the water, so the sky turns black.

In short: blue ocean, blue sky.` },
      { model_name: "Sample answer B", provider: "sample", model_id: "sample-b", response_text: `Air scatters blue light more than red light, because blue has a shorter wavelength. This is called Rayleigh scattering. The scattered blue light reaches your eyes from all over the sky.` },
    ],
  },
];
