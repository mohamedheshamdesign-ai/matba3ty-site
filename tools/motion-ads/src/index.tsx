import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {BagsLoop, CardsLoop, FlyersLoop, MugsLoop, RollUpLoop, StickersLoop} from './loops';
import {AdTemplate} from './ads';
import {ExplainerFinishing, ExplainerHowToOrder, ExplainerPrepareFile} from './explainers';

const FPS = 24;

// Mohamed-approved prices only (cards + flyers). Flyers: no invented
// turnaround — positioning line used instead.
const cardsAd = {productName: 'كروت شخصية', priceLine: 'من 200 جنيه · 100 كارت', turnaroundLine: 'تنفيذ 24–48 ساعة', ctaLine: 'اطلب على واتساب'};
const flyersAd = {productName: 'فلاير', priceLine: 'من 250 جنيه · 100 فلاير', turnaroundLine: 'أسرع طباعة بدون تعقيد', ctaLine: 'اطلب على واتساب'};

const Root: React.FC = () => (
  <>
    {/* A — product-page loops, 960x720, 5s */}
    <Composition id="CardsLoop" component={CardsLoop} durationInFrames={120} fps={FPS} width={960} height={720} />
    <Composition id="FlyersLoop" component={FlyersLoop} durationInFrames={120} fps={FPS} width={960} height={720} />
    <Composition id="StickersLoop" component={StickersLoop} durationInFrames={120} fps={FPS} width={960} height={720} />
    <Composition id="RollUpLoop" component={RollUpLoop} durationInFrames={120} fps={FPS} width={960} height={720} />
    <Composition id="BagsLoop" component={BagsLoop} durationInFrames={120} fps={FPS} width={960} height={720} />
    <Composition id="MugsLoop" component={MugsLoop} durationInFrames={120} fps={FPS} width={960} height={720} />

    {/* B — data-driven ad template examples, 6s */}
    <Composition id="CardsAdReel" component={AdTemplate} durationInFrames={144} fps={FPS} width={1080} height={1920} defaultProps={cardsAd} />
    <Composition id="CardsAdSquare" component={AdTemplate} durationInFrames={144} fps={FPS} width={1080} height={1080} defaultProps={cardsAd} />
    <Composition id="CardsAdWide" component={AdTemplate} durationInFrames={144} fps={FPS} width={1920} height={1080} defaultProps={cardsAd} />
    <Composition id="FlyersAdReel" component={AdTemplate} durationInFrames={144} fps={FPS} width={1080} height={1920} defaultProps={flyersAd} />
    <Composition id="FlyersAdSquare" component={AdTemplate} durationInFrames={144} fps={FPS} width={1080} height={1080} defaultProps={flyersAd} />
    <Composition id="FlyersAdWide" component={AdTemplate} durationInFrames={144} fps={FPS} width={1920} height={1080} defaultProps={flyersAd} />
    {/* Generic template compositions — pass --props='{"productName":...}' */}
    <Composition id="AdReel" component={AdTemplate} durationInFrames={144} fps={FPS} width={1080} height={1920} defaultProps={cardsAd} />
    <Composition id="AdSquare" component={AdTemplate} durationInFrames={144} fps={FPS} width={1080} height={1080} defaultProps={cardsAd} />
    <Composition id="AdWide" component={AdTemplate} durationInFrames={144} fps={FPS} width={1920} height={1080} defaultProps={cardsAd} />

    {/* C — explainers, 1280x720 */}
    <Composition id="ExplainerHowToOrder" component={ExplainerHowToOrder} durationInFrames={432} fps={FPS} width={1280} height={720} />
    <Composition id="ExplainerPrepareFile" component={ExplainerPrepareFile} durationInFrames={480} fps={FPS} width={1280} height={720} />
    <Composition id="ExplainerFinishing" component={ExplainerFinishing} durationInFrames={456} fps={FPS} width={1280} height={720} />
  </>
);

registerRoot(Root);
