import type Anthropic from "@anthropic-ai/sdk";

//claude opus 5.5 prices, in US dollars per million tokens
const PRICE_PER_MILLION_TOKENS={
    input:4 ,
    output:20,
};

//only the two fields we need from claude's usage report
type TokenUsage=Pick<Anthropic.Usage, "input_tokens"|"output_tokens">;

//turns a review's token counts into it's cost in dollars
export function reviewCostUsd(usage:TokenUsage):number{
    const inputCost=usage.input_tokens * PRICE_PER_MILLION_TOKENS.input;
    const outputCost=usage.output_tokens * PRICE_PER_MILLION_TOKENS.output;
    return(inputCost+outputCost)/1_000_000;
}

//shows a cost the way people read money: "$0.029", or "<$0.001" for tiny amounts
export function formatUsd(amount:number):string{
    if(amount > 0 && amount < 0.001){
        return "<$0.001";
    }
    return `$${amount.toFixed(3)}`;
}
