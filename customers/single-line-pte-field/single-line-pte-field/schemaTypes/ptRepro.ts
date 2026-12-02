import {defineType, defineField, defineArrayMember} from 'sanity'

export const ptRepro = defineType({
  name: 'ptRepro',
  title: 'PT repro',
  type: 'document',
  fields: [
    // Control: standard Portable Text
    defineField({
      name: 'heroBodyText',
      title: 'Hero body text (standard PT)',
      type: 'array',
      of: [
        defineArrayMember({type: 'block'}),
        defineArrayMember({type: 'accordion'}),
        defineArrayMember({type: 'cta'}),
      ],
    }),
    // Bug: one-line Portable Text
    defineField({
      name: 'familyText',
      title: 'Part of the family (one-line PT)',
      type: 'array',
      of: [
        defineArrayMember({
          type: 'block',
          options: {oneLine: true},
        }),
        defineArrayMember({type: 'accordion'}),
        defineArrayMember({type: 'cta'}),
      ],
    }),
  ],
})