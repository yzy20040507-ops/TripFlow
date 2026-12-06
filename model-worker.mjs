import { CreateMLCEngine, prebuiltAppConfig } from './web-llm.mjs';

let engine;
self.onmessage = async ({ data }) => {
  try {
    if (!engine) {
      const adapter = await navigator.gpu?.requestAdapter();
      if (!adapter) throw Error('WebGPU is unavailable');
      const precision = adapter.features.has('shader-f16') ? 'q4f16_1' : 'q4f32_1';
      const model = `Qwen2.5-0.5B-Instruct-${precision}-MLC`;
      if (!prebuiltAppConfig.model_list.some(({ model_id }) => model_id === model)) throw Error('Model is unavailable');
      engine = await CreateMLCEngine(model, {
        initProgressCallback: ({ progress, text }) => self.postMessage({ progress, stage: text }),
      }, { context_window_size: 2048 });
    }
    const result = await engine.chat.completions.create({
      messages: data.messages,
      max_tokens: 240,
      temperature: 0,
      response_format: { type: 'json_object' },
    });
    self.postMessage({ content: result.choices[0]?.message.content });
  } catch (error) {
    self.postMessage({ error: String(error?.message || error) });
  }
};
