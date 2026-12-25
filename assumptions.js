(function () {
  "use strict";

  function initialExamples(fields, sample, values, saved) {
    const tracked = Array.isArray(saved.exampleFields);
    return fields.filter(({ key }) => {
      if (tracked && Object.hasOwn(saved, key) && saved[key] === values[key]) {
        return saved.exampleFields.includes(key);
      }
      return sample[key] != null && sample[key] === values[key];
    }).map(({ key }) => key);
  }

  function confirmExamples(examples, keys) {
    return examples.filter((key) => !keys.includes(key));
  }

  function transferExamples(targetExamples, sourceExamples, keys) {
    return [
      ...confirmExamples(targetExamples, keys),
      ...keys.filter((key) => sourceExamples.includes(key)),
    ];
  }

  const assumptions = { initialExamples, confirmExamples, transferExamples };
  if (typeof module === "object" && module.exports) module.exports = assumptions;
  else window.StickerAssumptions = assumptions;
})();
