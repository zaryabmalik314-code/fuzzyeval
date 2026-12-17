// Hand-written answers for the keyless example. Not model output.
export const SAMPLE_PROMPT = "Why is the sky blue?";

export const SAMPLE_RESPONSES = [
  {
    model_name: "Sample answer A",
    provider: "sample",
    model_id: "sample-a",
    sample: true,
    response_text: `Sunlight looks white, but it is a mix of every colour. As it passes through the air, gas molecules scatter the light in all directions.

**Shorter wavelengths scatter far more than longer ones.** This is called Rayleigh scattering, and its strength grows with the inverse fourth power of wavelength. Blue light is scattered several times more than red.

So when you look up, away from the sun, you mostly see scattered blue light.

- **Why not violet?** The sun gives off less of it, the upper atmosphere absorbs some, and our eyes are less sensitive to it.
- **Why are sunsets red?** The light crosses much more air, so most of the blue has been scattered out before it reaches you.`,
  },
  {
    model_name: "Sample answer B",
    provider: "sample",
    model_id: "sample-b",
    sample: true,
    response_text: `The sky is blue because air scatters blue light more than red light.

Sunlight contains all colours. Blue has a shorter wavelength, so tiny gas molecules in the atmosphere bounce it around more. That scattered blue light reaches your eyes from every part of the sky.`,
  },
];
