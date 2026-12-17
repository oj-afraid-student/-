import 'server-only';
import { ApiError } from '@/server/http';
import { figureBoxSchema, problemSchema, type StudyProblem } from '@/shared/study-contract';
import { modelJson, type ModelContent } from './model';
import { reviewDiagram } from './diagram-review';
import { RECOGNITION_TEMPLATE, RECOGNITION_LENGTH_RETRY } from './recognition-template';

const PHYSICS_TRANSCRIPTION = `
【物理题专用校对】
逐个绑定物体、质量、初末速度、方向和单位，区分碰前/碰后、相对/对地、光滑/粗糙与是否粘连。逐字核对负号、小数点、上下标、指数及 g/kg、cm/m、ms/s、m/s、m/s²，不换算不补值。
图表须保留坐标轴、单位、分段拐点与图例，箭头只按标注说明方向。仅从图读出的可靠条件也写入 conditions，在 diagram 写可见证据。不确定处放 uncertainties，不得凭外观假定弹性或守恒。选项配图按 A-D 分开描述。
若有独立的物理示意图或曲线图，额外返回 figureBox:[左,上,右,下]，以整张输入图左上角为(0,0)、右下角为(1000,1000)。紧贴完整配图外缘，包含箭头、轴名与单位，不含相邻题和正文。无独立配图、纯文字输入或无法定位时省略此字段。`;
export async function recognizeStudyProblem(
  text: string,
  photo?: string,
  subject: 'MATH' | 'PHYSICS' = 'MATH',
): Promise<StudyProblem> {
  const content: ModelContent = photo
    ? [
        {
          type: 'text',
          text: JSON.stringify({
            supplementaryText: text,
            task: '识别主体题目，排除邻题和批注；保留全部小问。',
          }),
        },
        { type: 'image_url', image_url: { url: photo } },
      ]
    : text;
  const physics = subject === 'PHYSICS';
  const template = physics ? RECOGNITION_TEMPLATE + PHYSICS_TRANSCRIPTION : RECOGNITION_TEMPLATE;
  const output = await modelJson(template, content, 8000, {
    recoverLength: true,
    timeoutMs: 70000,
    lengthRetryInstruction: RECOGNITION_LENGTH_RETRY,
  });
  // Optional localization must never discard a usable transcript.
  const transcript =
    output && typeof output === 'object' && 'figureBox' in output
      ? {
          ...output,
          figureBox:
            physics && photo ? figureBoxSchema.safeParse(output.figureBox).data : undefined,
        }
      : output;
  const parsed = problemSchema.safeParse(transcript);
  if (!parsed.success)
    throw new ApiError(
      'SERVICE_UNAVAILABLE',
      503,
      '模型返回的题目结构不完整，请重试或补充主体题目文字。',
    );
  const recognized = parsed.data;
  if (physics || !photo || !recognized.diagram?.length) return recognized;
  try {
    return await reviewDiagram(recognized, photo);
  } catch {
    return {
      ...recognized,
      uncertainties: [
        ...recognized.uncertainties,
        '图示复核未完成：已保留题干识别结果，请对照原图检查点边关系。',
      ].slice(-20),
    };
  }
}
