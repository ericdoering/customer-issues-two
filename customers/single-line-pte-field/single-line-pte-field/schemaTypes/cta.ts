import {defineType, defineField} from 'sanity'

export const cta = defineType({
  name: 'cta',
  title: 'CTA',
  type: 'object',
  fields: [
    defineField({name: 'label', title: 'Label', type: 'string'}),
    defineField({
      name: 'link',
      title: 'Link',
      type: 'reference',
      to: [{type: 'model'}],
    }),
  ],
})