import type { PortableTextBlock } from "@portabletext/react";

export interface QaPairRespondentValue {
  _key?: string;
  /**
   * Points at the `_key` of one of `article.subjects[]`. Required on
   * multi-subject interviews' `key`/`quote` pairs; auto-resolved to
   * `subjects[0]` on single-subject interviews. Populated by the
   * `RespondentPicker` custom Studio input.
   */
  respondentKey?: string;
  answer?: PortableTextBlock[];
}

export interface QaPairValue {
  _key?: string;
  question?: string;
  tag?: string;
  respondents?: QaPairRespondentValue[];
}
