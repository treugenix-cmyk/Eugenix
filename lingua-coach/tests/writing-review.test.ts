import {expect,it} from "vitest";
import {review} from "../lib/writing-review";
import type {Point} from "../lib/hanzi";
import {componentMeaning,componentCount} from "../lib/hanzi-structure";
const lines:Point[][]=[[[0,0],[500,0]],[[500,800],[0,800]]];
it("distinguishes shape, sequence, direction and missing strokes",()=>{
 expect(review(lines,lines,[]).notes).toEqual([]);
 expect(review([[...lines[0]].reverse()],lines,[]).errors).toEqual(["direction"]);
 expect(review([...lines].reverse(),lines,[]).errors).toEqual(["order","order"]);
 expect(review([],lines,[]).notes).toHaveLength(1);
 expect(review([[[900,250],[910,255]]],lines,[]).errors).toEqual(["shape"]);
});
it("recognizes Kangxi units and variants",()=>{
 expect(componentMeaning("匚")).toBeTruthy();
 expect(componentMeaning("亻")).toBe("человек");
 expect(componentCount("龍",undefined)).toBe(1);
});
