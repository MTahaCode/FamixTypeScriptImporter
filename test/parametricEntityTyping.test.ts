import { Importer } from "../src/analyze";
import * as Famix from "../src/lib/famix/model/famix";
import {
  project,
  exportProjectSourceFilesForEndtoEndPharoTests,
} from "./testUtils";

const importer = new Importer();

project.createSourceFile(
  "parametricEntityTyping.ts",
  `
class Box<T> {
    value!: T;
    self!: Box<T>;
}

interface Pair<K, V> {
    key: K;
    val: V;
}

// StructuralEntity: Variable
const aVariable: Box<string> = new Box();

// StructuralEntity: Property (class) and PropertySignature (interface)
class Holder {
    aProperty!: Box<number>;
    get anAccessor(): Box<boolean> { return new Box(); }
    aMethod(): Pair<string, number> { return null as any; }
}

interface HolderInterface {
    aPropertySignature: Box<string>;
}

// StructuralEntity: Parameter / BehavioralEntity: Function
function aFunction(aParameter: Box<boolean>): Box<number> {
    return new Box();
}

// BehavioralEntity: ArrowFunction
const anArrowHolder = (): Box<string> => new Box();

// Wrapped uses
const anArray: Box<string>[] = [];
const aUnion: Box<string> | null = null;
const aNested: Map<string, Box<number>> = new Map();

// Not parametric
const aLibraryType: Map<string, number> = new Map();
function aGenericFunction<T>(t: T): void {}
const anAssertion = null as unknown as Box<string>;
`,
);

exportProjectSourceFilesForEndtoEndPharoTests(project, __filename);

const fmxRep = importer.famixRepFromProject(project);

const allTypings = (): Famix.EntityTyping[] => [
  ...(fmxRep._getAllEntitiesWithType("EntityTyping") as Set<Famix.EntityTyping>),
  ...(fmxRep._getAllEntitiesWithType("ParametricEntityTyping") as Set<Famix.EntityTyping>),
];

const typingsOf = (predicate: (e: Famix.Entity) => boolean) =>
  allTypings().filter((t) => predicate(t.typedEntity));

const typingOfNamed = (name: string) => {
  const typings = typingsOf((e) => (e as Famix.NamedEntity).name === name);
  expect(typings.length).toBe(1); // exactly one typing per entity, no duplicates
  return typings[0];
};

const concretizationsOf = (typing: Famix.EntityTyping) =>
  Array.from((typing as Famix.ParametricEntityTyping).concretizations)
    .map((c) => `${c.typeParameter.name}=${c.typeArgument.name}`)
    .sort();

const expectParametric = (typing: Famix.EntityTyping, expected: string[]) => {
  expect(typing).toBeInstanceOf(Famix.ParametricEntityTyping);
  expect(typing.typedEntity.typing).toBe(typing); // the entity points to this typing
  expect(concretizationsOf(typing)).toEqual(expected.sort());
  (typing as Famix.ParametricEntityTyping).concretizations.forEach((c) =>
    expect(c.triggeringAssociation).toBe(typing),
  );
};

const expectPlain = (typing: Famix.EntityTyping) => {
  expect(typing).not.toBeInstanceOf(Famix.ParametricEntityTyping);
  expect(typing.typedEntity.typing).toBe(typing);
};

describe("ParametricEntityTyping for structural and behavioral entities", () => {
  describe("StructuralEntity", () => {
    it("Variable: const aVariable: Box<string>", () => {
      const typing = typingOfNamed("aVariable");
      expect(typing.typedEntity).toBeInstanceOf(Famix.Variable);
      expect(typing.declaredType.name).toBe("Box");
      expectParametric(typing, ["T=string"]);
    });

    it("Parameter: aParameter: Box<boolean>", () => {
      const typing = typingOfNamed("aParameter");
      expect(typing.typedEntity).toBeInstanceOf(Famix.Parameter);
      expectParametric(typing, ["T=boolean"]);
    });

    it("Property: aProperty: Box<number>", () => {
      const typing = typingOfNamed("aProperty");
      expect(typing.typedEntity).toBeInstanceOf(Famix.Property);
      expectParametric(typing, ["T=number"]);
    });

    it("Property signature: aPropertySignature: Box<string>", () => {
      const typing = typingOfNamed("aPropertySignature");
      expectParametric(typing, ["T=string"]);
    });
  });

  describe("BehavioralEntity", () => {
    it("Function: aFunction(): Box<number>", () => {
      const typing = typingOfNamed("aFunction");
      expect(typing.typedEntity).toBeInstanceOf(Famix.Function);
      expectParametric(typing, ["T=number"]);
    });

    it("Method: aMethod(): Pair<string, number>", () => {
      const typing = typingOfNamed("aMethod");
      expect(typing.typedEntity).toBeInstanceOf(Famix.Method);
      expect(typing.declaredType.name).toBe("Pair");
      expectParametric(typing, ["K=string", "V=number"]);
    });

    it("Accessor: get anAccessor(): Box<boolean>", () => {
      const typing = typingOfNamed("anAccessor");
      expectParametric(typing, ["T=boolean"]);
    });

    it("ArrowFunction: (): Box<string> => ...", () => {
      const typings = typingsOf((e) => e instanceof Famix.ArrowFunction);
      expect(typings.length).toBe(1);
      expectParametric(typings[0], ["T=string"]);
    });
  });

  describe("wrapped generic types", () => {
    it("array: Box<string>[]", () => {
      expectParametric(typingOfNamed("anArray"), ["T=string"]);
    });

    it("union: Box<string> | null", () => {
      expectParametric(typingOfNamed("aUnion"), ["T=string"]);
    });

    it("nested argument: Map<string, Box<number>>", () => {
      expectParametric(typingOfNamed("aNested"), ["T=number"]);
    });
  });

  describe("not parametric", () => {
    it("library generic: Map<string, number>", () => {
      expectPlain(typingOfNamed("aLibraryType"));
    });

    it("generic function with non-generic return type: aGenericFunction<T>(): void", () => {
      expectPlain(typingOfNamed("aGenericFunction"));
    });

    it("self reference repeating the type parameter: self: Box<T>", () => {
      expectPlain(typingOfNamed("self"));
    });

    it("type assertion without annotation: null as unknown as Box<string>", () => {
      expectPlain(typingOfNamed("anAssertion"));
    });
  });
});
